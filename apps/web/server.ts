/**
 * Custom Next.js server with WebSocket support
 *
 * This wraps the Next.js server to add WebSocket capabilities for real-time
 * multiplayer game communication.
 *
 * IMPORTANT: WebSocket routes use /ws/* NOT /api/* to avoid Payload CMS catch-all.
 *
 * Architecture:
 * - Event Bus: Central pub/sub for all real-time events
 * - WebSocket Adapter: Bridges WS connections to event bus
 */

import 'dotenv/config'

import { createServer } from 'http'
import { parse } from 'url'
import next from 'next'
import { WebSocketServer, WebSocket } from 'ws'
import { z } from 'zod'
import { getPayload } from 'payload'
import config from './src/payload.config'
import { getEventBus, closeEventBus, Channels } from './src/server/eventBus'

// Schema for incoming WebSocket messages
const ClientMessageSchema = z.object({
  type: z.string(),
  channel: z.string().optional(),
  payload: z.unknown().optional(),
})

const dev = process.env.NODE_ENV !== 'production'
const hostname = process.env.HOSTNAME || 'localhost'
const port = parseInt(process.env.PORT || '3000', 10)

const app = next({ dev, hostname, port })
const handle = app.getRequestHandler()

// Initialize event bus
const eventBus = getEventBus()

// Track WebSocket connections by session
const sessionConnections = new Map<string, Set<WebSocket>>()

// Track service WebSocket connections
const serviceConnections = new Map<string, WebSocket>()

app.prepare().then(async () => {
  const server = createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url!, true)
      await handle(req, res, parsedUrl)
    } catch (err) {
      console.error('Error handling request:', err)
      res.statusCode = 500
      res.end('Internal server error')
    }
  })

  // WebSocket server
  const wss = new WebSocketServer({ noServer: true })

  // Handle WebSocket upgrade requests
  server.on('upgrade', (req, socket, head) => {
    const { pathname } = parse(req.url || '', true)

    // Match /ws/service/:serviceId (internal service connections)
    // Services like imagegen connect here to receive requests and send responses
    const serviceWsMatch = pathname?.match(/^\/ws\/service\/([^/]+)$/)
    if (serviceWsMatch) {
      const serviceId = serviceWsMatch[1]

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req)
        handleServiceWebSocketConnection(ws, serviceId)
      })
      return
    }

    // Match /ws/game/:sessionId (multiplayer game WebSocket)
    // NOTE: Must be outside /api/ to avoid Payload CMS catch-all route
    const gameWsMatch = pathname?.match(/^\/ws\/game\/([^/]+)$/)
    if (gameWsMatch) {
      const sessionId = gameWsMatch[1]

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req)
        handleGameWebSocketConnection(ws, sessionId)
      })
      return
    }

    // Don't destroy - let Next.js handle HMR and other WebSocket connections
    // This is important for /_next/webpack-hmr
  })

  // Service WebSocket connection handler
  // Internal services (like imagegen) connect here to receive requests and send responses
  function handleServiceWebSocketConnection(ws: WebSocket, serviceId: string) {
    console.log(`[Service-WS] Service connected: ${serviceId}`)

    // Mark as alive for ping/pong
    ;(ws as any).isAlive = true
    ;(ws as any).isService = true

    ws.on('pong', () => {
      ;(ws as any).isAlive = true
    })

    // Track connection
    serviceConnections.set(serviceId, ws)

    // Subscribe to service-specific request channels
    // For imagegen, this is 'imagegen:requests'
    const requestChannel = `${serviceId}:requests`
    const unsubRequests = eventBus.subscribe(requestChannel, (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        console.log(`[Service-WS] Forwarding request to ${serviceId}:`, event.type)
        ws.send(JSON.stringify(event))
      }
    })

    // Handle incoming messages from service (progress, completion, errors)
    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString())
        console.log(`[Service-WS] Received from ${serviceId}:`, parsed.type)

        // Forward to appropriate channel (e.g., imagegen:abc123:progress)
        if (parsed.channel) {
          eventBus.publish(parsed.channel, {
            id: `${parsed.type.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: parsed.type,
            channel: parsed.channel,
            timestamp: Date.now(),
            source: { type: 'service' as const, id: serviceId },
            payload: parsed.payload,
          })
        }
      } catch (err) {
        console.error('[Service-WS] Message handling error:', err)
      }
    })

    // Cleanup on close
    ws.on('close', (code) => {
      console.log(`[Service-WS] Service disconnected: ${serviceId} (code=${code})`)
      unsubRequests()
      serviceConnections.delete(serviceId)
    })

    ws.on('error', (err) => {
      console.error(`[Service-WS] Error for ${serviceId}:`, err)
    })
  }

  // Game WebSocket connection handler
  // The sessionId param may be either a session ID or a packId (for world generation)
  async function handleGameWebSocketConnection(ws: WebSocket, sessionId: string) {
    console.log(`[Game-WS] Client connected: id=${sessionId}`)

    // Mark as alive for ping/pong
    ;(ws as any).isAlive = true

    ws.on('pong', () => {
      ;(ws as any).isAlive = true
    })

    // Track connection
    if (!sessionConnections.has(sessionId)) {
      sessionConnections.set(sessionId, new Set())
    }
    sessionConnections.get(sessionId)!.add(ws)

    // Look up session to get worldPackId for proper channel subscription
    // If not found as session, it might be a packId directly (for world generation)
    let worldPackId: string | null = null
    let isWorldGenConnection = false

    try {
      const payload = await getPayload({ config })

      // First, try to find a session with this ID
      const sessions = await payload.find({
        collection: 'sessions',
        where: { sessionId: { equals: sessionId } },
        limit: 1,
      })

      if (sessions.docs.length > 0 && sessions.docs[0].worldPackId) {
        worldPackId = sessions.docs[0].worldPackId
        console.log(`[Game-WS] Session ${sessionId} has worldPackId: ${worldPackId}`)
      } else {
        // Not a session - check if it's a packId directly (world generation)
        const worlds = await payload.find({
          collection: 'worlds',
          where: { packId: { equals: sessionId } },
          limit: 1,
        })

        if (worlds.docs.length > 0) {
          worldPackId = sessionId
          isWorldGenConnection = true
          console.log(`[Game-WS] World generation connection for packId: ${worldPackId}`)
        }
      }
    } catch (err) {
      console.warn('[Game-WS] Could not look up session/world:', err)
    }

    // Subscribe to session events (only if this is a session connection)
    const unsubState = !isWorldGenConnection
      ? eventBus.subscribe(Channels.state(sessionId), (event) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(event))
          }
        })
      : () => {} // No-op for world gen connections

    // Subscribe to worldGen with the correct packId
    // For world gen connections, use the packId directly
    // For session connections, use the looked-up worldPackId
    const worldGenChannel = worldPackId ? Channels.worldGen(worldPackId) : null
    console.log(`[Game-WS] Subscribing to worldGen channel: ${worldGenChannel}`)

    const unsubWorldGen = worldPackId
      ? eventBus.subscribe(Channels.worldGen(worldPackId), (event) => {
          console.log(`[Game-WS] Received worldGen event: ${event.type}`)
          if (ws.readyState === WebSocket.OPEN) {
            console.log(`[Game-WS] Forwarding to WebSocket: ${event.type}`)
            ws.send(JSON.stringify(event))
          } else {
            console.log(`[Game-WS] WebSocket not open (state: ${ws.readyState})`)
          }
        })
      : () => {} // No-op if no worldPackId

    const unsubChat = eventBus.subscribe(Channels.chat(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event))
      }
    })

    // Subscribe to image generation progress events using pattern matching
    // Pattern: imagegen:*:progress
    const unsubImageGen = eventBus.psubscribe('imagegen:*:progress', (channel, event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event))
      }
    })

    // Handle incoming messages from client
    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString())
        const result = ClientMessageSchema.safeParse(parsed)

        if (!result.success) {
          console.warn('[Game-WS] Invalid message format:', result.error.message)
          return
        }

        const message = result.data
        console.log(`[Game-WS] Received message from ${sessionId}:`, message.type)

        // Only allow publishing to specific client-safe channels (security)
        // Clients can only publish to chat, interrupt, action, and imagegen requests
        if (message.channel) {
          const allowedChannels = [
            Channels.chat(sessionId),
            `session:${sessionId}:interrupt`,
            `session:${sessionId}:action`,
            Channels.imageGenRequests(), // Allow image generation requests
          ]
          const isAllowed = allowedChannels.includes(message.channel)

          if (!isAllowed) {
            console.warn(`[Game-WS] Blocked publish to unauthorized channel: ${message.channel}`)
            return
          }

          eventBus.publish(message.channel, {
            id: `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: message.type,
            channel: message.channel,
            timestamp: Date.now(),
            source: { type: 'client', role: 'player' }, // TODO: Get role from auth
            sessionId,
            payload: message.payload,
          })
        }
      } catch (err) {
        console.error('[Game-WS] Message handling error:', err)
      }
    })

    // Cleanup on close
    ws.on('close', (code, reason) => {
      console.log(`[Game-WS] Connection closed: code=${code} reason=${reason?.toString()}`)
      unsubState()
      unsubWorldGen()
      unsubChat()
      unsubImageGen()

      const connections = sessionConnections.get(sessionId)
      if (connections) {
        connections.delete(ws)
        if (connections.size === 0) {
          sessionConnections.delete(sessionId)
        }
      }
    })

    ws.on('error', (err) => {
      console.error('[Game-WS] Error:', err)
    })
  }

  // Ping interval to keep connections alive
  const pingInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if ((ws as any).isAlive === false) {
        console.log('[Game-WS] Terminating inactive connection')
        ws.terminate()
        continue
      }
      ;(ws as any).isAlive = false
      ws.ping()
    }
  }, 30000)

  wss.on('close', () => {
    clearInterval(pingInterval)
  })

  // Graceful shutdown
  const shutdown = async () => {
    console.log('[Server] Shutting down...')

    clearInterval(pingInterval)

    // Close all WebSocket connections
    wss.clients.forEach((ws) => {
      ws.close(1001, 'Server shutting down')
    })

    // Close event bus
    await closeEventBus()

    // Close HTTP server
    server.close(() => {
      console.log('[Server] HTTP server closed')
      process.exit(0)
    })
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)

  // Start server
  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`)
    console.log(`> WebSocket server listening on ws://${hostname}:${port}`)
    console.log(`> Admin panel: http://${hostname}:${port}/admin`)
  })
})
