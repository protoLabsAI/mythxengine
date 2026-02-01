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
    const { pathname, query } = parse(req.url || '', true)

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

  // Game WebSocket connection handler
  async function handleGameWebSocketConnection(ws: WebSocket, sessionId: string) {
    console.log(`[Game-WS] Client connected: session=${sessionId}`)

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
    let worldPackId: string | null = null
    try {
      const payload = await getPayload({ config })
      const sessions = await payload.find({
        collection: 'sessions',
        where: { sessionId: { equals: sessionId } },
        limit: 1,
      })
      if (sessions.docs.length > 0 && sessions.docs[0].worldPackId) {
        worldPackId = sessions.docs[0].worldPackId
        console.log(`[Game-WS] Session ${sessionId} has worldPackId: ${worldPackId}`)
      }
    } catch (err) {
      console.warn('[Game-WS] Could not look up session worldPackId:', err)
    }

    // Subscribe to session events and forward to WebSocket
    const unsubState = eventBus.subscribe(Channels.state(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event))
      }
    })

    // Subscribe to worldGen with the correct packId (not sessionId)
    const unsubWorldGen = worldPackId
      ? eventBus.subscribe(Channels.worldGen(worldPackId), (event) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(event))
          }
        })
      : () => {} // No-op if no worldPackId

    const unsubChat = eventBus.subscribe(Channels.chat(sessionId), (event) => {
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
        // Clients can only publish to chat and interrupt - NOT state (server-only)
        if (message.channel) {
          const allowedChannels = [
            Channels.chat(sessionId),
            `session:${sessionId}:interrupt`,
            `session:${sessionId}:action`,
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
