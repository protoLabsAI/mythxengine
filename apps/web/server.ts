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

import "dotenv/config";

// `@mythxengine/storage` lazy-loads `bun:sqlite` via createRequire.
// Production runs under the Bun sidecar; vitest patches Module._load.
// `tsx server.ts` (Node) has neither, so we install the same shim here
// before any storage import resolves. Mirrors the vitest-only setup at
// packages/storage/src/__tests__/setup/bun-sqlite-mock.ts.
//
// `better-sqlite3` is loaded lazily via createRequire (NOT a top-level
// import) so that production startup paths shipping with `--production`
// deps aren't forced to install it. The `start` script runs this file
// under Node, but environments without devDependencies will simply
// fail-soft inside the try/catch — Bun (which has bun:sqlite built-in)
// never even reaches this branch.
import { Module, createRequire as _createRequire } from "node:module";
{
  type _PatchedModule = {
    _load: (request: unknown, ...rest: unknown[]) => unknown;
    __bunSqliteShimInstalled__?: boolean;
  };
  const _moduleRef = Module as unknown as _PatchedModule;
  if (!_moduleRef.__bunSqliteShimInstalled__) {
    let _shim: { Database: unknown } | null = null;
    try {
      const _req = _createRequire(import.meta.url);
      const _bs = _req("better-sqlite3") as unknown;
      _shim = { Database: _bs };
    } catch (err) {
      // No better-sqlite3 in this environment (e.g. production-only
      // install of `apps/web` deps). Storage calls will fail at
      // first use with a clear "Cannot find module bun:sqlite" — same
      // behavior as before this shim, just localized to runtime
      // instead of crashing import-time.
      console.warn(
        "[server] better-sqlite3 not available; bun:sqlite shim disabled. " +
          "If running under Node, install dev deps:",
        err instanceof Error ? err.message : err
      );
    }
    if (_shim) {
      const _original = _moduleRef._load;
      _moduleRef._load = function (request: unknown, ...rest: unknown[]) {
        if (request === "bun:sqlite") return _shim;
        return _original.call(this, request, ...rest);
      };
      _moduleRef.__bunSqliteShimInstalled__ = true;
    }
  }
}

import { createServer, IncomingMessage } from "http";
import { mkdirSync } from "fs";
import { parse } from "url";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { z } from "zod";
import {
  getDb,
  getSessionMeta,
  startGameplayEventSink,
  createRewardReconciler,
} from "@mythxengine/storage";
import { getEventBus, closeEventBus, Channels, type BusEvent } from "./src/server/eventBus";
import { startGameLoop, stopGameLoop } from "./src/server/game-loop";
import { startImageGenHandler } from "./src/server/imagegen/handler";
import { verifySessionToken } from "./src/lib/session-token";

// Shared SQLite database — single source of truth in
// src/lib/data-paths.ts so the gameplay-events sink writer (here)
// and the route handlers (readers) always agree on which file.
//
// We also stamp `RPG_MCP_DATA_DIR` from the resolved DATA_DIR so any
// downstream package that uses its own resolution (e.g.
// `packages/agents/src/config/connections-resolver.ts` reads
// `llm-connections.json` from `$RPG_MCP_DATA_DIR/data` or
// `cwd()/data`) lands on the same canonical path. Without this the
// agents resolver would default to `apps/web/data/llm-connections.json`
// from cwd-based, while sessions live at `<repo>/data/` — the same
// dual-path bug that motivated #433/#436.
import { DATA_DIR, DB_PATH } from "./src/lib/data-paths";
if (!process.env.RPG_MCP_DATA_DIR) {
  process.env.RPG_MCP_DATA_DIR = DATA_DIR;
}
import {
  type ExtendedWebSocket,
  type SessionConnections,
  type ConnectionRole,
  createSessionConnections,
  addConnection,
  removeConnection,
  hasConnections,
  parseConnectionParams,
} from "./src/server/websocket/types";

// Schema for incoming WebSocket messages
const ClientMessageSchema = z.object({
  type: z.string(),
  channel: z.string().optional(),
  payload: z.unknown().optional(),
});

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

// Service authentication token (should be set in environment)
const SERVICE_AUTH_TOKEN = process.env.SERVICE_AUTH_TOKEN || "";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Initialize event bus
const eventBus = getEventBus();

// Track WebSocket connections by session with role-based routing
const sessionConnections = new Map<string, SessionConnections>();

// Track service WebSocket connections
const serviceConnections = new Map<string, ExtendedWebSocket>();

/**
 * Validate service authentication token from request
 */
function validateServiceToken(req: IncomingMessage): boolean {
  // In development without token configured, allow connections
  if (dev && !SERVICE_AUTH_TOKEN) {
    console.warn(
      "[Service-WS] Warning: SERVICE_AUTH_TOKEN not set, allowing unauthenticated service connections in dev mode"
    );
    return true;
  }

  // Check Authorization header
  const authHeader = req.headers["authorization"];
  if (authHeader) {
    const [scheme, token] = authHeader.split(" ");
    if (scheme === "Bearer" && token === SERVICE_AUTH_TOKEN) {
      return true;
    }
  }

  // Check query parameter as fallback
  const { query } = parse(req.url || "", true);
  if (query.token === SERVICE_AUTH_TOKEN) {
    return true;
  }

  return false;
}

app.prepare().then(async () => {
  // Ensure data directory exists on startup
  mkdirSync(DATA_DIR, { recursive: true });

  // Start the game loop service singleton
  startGameLoop();

  // Start the in-process imagegen handler unless IMAGEGEN_SIDECAR=true, which
  // means an external services/imagegen Python service is handling generation
  // (cloud GPU deployment). Running both simultaneously races on imagegen:requests.
  const stopImageGen =
    process.env.IMAGEGEN_SIDECAR !== "true" ? startImageGenHandler(eventBus) : () => {};

  // Gameplay-events training sink — captures domain events into the
  // append-only gameplay_events table for fine-tuning data.
  // Defaults to "anonymous" privacy: free-text + character names hashed
  // at write time. See docs/finetuning-data-pipeline.md.
  // MYTHX_TRAINING_CAPTURE=off disables the sink entirely (per-machine
  // opt-out for users who decline data capture even at the
  // anonymized/local level).
  const gameplayDb = getDb(DB_PATH);
  // Validate the env var against the union explicitly — a typo like
  // `partial` would otherwise pass the type assertion and slip past
  // the sink's `off` check, running with unintended behavior.
  type TrainingPrivacy = "off" | "anonymous" | "full";
  const rawPrivacy = process.env.MYTHX_TRAINING_CAPTURE ?? "anonymous";
  const isTrainingPrivacy = (s: string): s is TrainingPrivacy =>
    s === "off" || s === "anonymous" || s === "full";
  let trainingPrivacy: TrainingPrivacy;
  if (isTrainingPrivacy(rawPrivacy)) {
    trainingPrivacy = rawPrivacy;
  } else {
    console.warn(
      `[Server] Invalid MYTHX_TRAINING_CAPTURE='${rawPrivacy}' — falling back to ` +
        `'anonymous'. Allowed: off | anonymous | full.`
    );
    trainingPrivacy = "anonymous";
  }
  const rewardReconciler = createRewardReconciler({ db: gameplayDb });
  const gameplaySink = startGameplayEventSink({
    db: gameplayDb,
    psubscribe: (pattern, handler) =>
      // The eventBus's psubscribe gives `(channel, event)`; the sink
      // only needs the event itself, so wrap to match its signature.
      eventBus.psubscribe(pattern, (_channel, event) =>
        handler(event as Parameters<typeof handler>[0])
      ),
    privacy: trainingPrivacy,
    // Wake the reconciler debounced timer on every persisted event so
    // reward signals (was_undone, was_thumbed) flow during play
    // instead of waiting for shutdown's flush(). Spec §4.3.
    onEventInserted: (sessionId) => rewardReconciler.scheduleSession(sessionId),
  });

  const server = createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url!, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error("Error handling request:", err);
      res.statusCode = 500;
      res.end("Internal server error");
    }
  });

  // WebSocket server
  const wss = new WebSocketServer({ noServer: true });

  // Handle WebSocket upgrade requests
  server.on("upgrade", (req, socket, head) => {
    const { pathname } = parse(req.url || "", true);

    // Match /ws/service/:serviceId (internal service connections)
    // Services like imagegen connect here to receive requests and send responses
    const serviceWsMatch = pathname?.match(/^\/ws\/service\/([^/]+)$/);
    if (serviceWsMatch) {
      const serviceId = serviceWsMatch[1];

      // Validate service token before upgrading
      if (!validateServiceToken(req)) {
        console.warn(`[Service-WS] Unauthorized connection attempt for service: ${serviceId}`);
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
        handleServiceWebSocketConnection(ws as ExtendedWebSocket, serviceId);
      });
      return;
    }

    // Match /ws/game/:sessionId (multiplayer game WebSocket)
    // NOTE: Must be outside /api/ to avoid Payload CMS catch-all route
    // Auth: reads mythx-session cookie, falls back to query params for legacy clients
    const gameWsMatch = pathname?.match(/^\/ws\/game\/([^/?]+)/);
    if (gameWsMatch) {
      const sessionId = gameWsMatch[1];

      // Try cookie-based auth first
      const cookieHeader = req.headers.cookie || "";
      const cookieMatch = cookieHeader.match(/mythx-session=([^;]+)/);
      const token = cookieMatch ? cookieMatch[1] : null;

      if (token) {
        verifySessionToken(token).then((identity) => {
          const role: ConnectionRole = identity?.isHost ? "gm" : identity ? "player" : "shared";
          const actorId = identity?.playerId;

          wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit("connection", ws, req);
            handleGameWebSocketConnection(ws as ExtendedWebSocket, sessionId, role, actorId);
          });
        });
      } else {
        // Fallback: query params (legacy clients without cookie)
        const { role, actorId } = parseConnectionParams(req.url || "");
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
          handleGameWebSocketConnection(ws as ExtendedWebSocket, sessionId, role, actorId);
        });
      }
      return;
    }

    // Don't destroy - let Next.js handle HMR and other WebSocket connections
    // This is important for /_next/webpack-hmr
  });

  // Service WebSocket connection handler
  // Internal services (like imagegen) connect here to receive requests and send responses
  function handleServiceWebSocketConnection(ws: ExtendedWebSocket, serviceId: string) {
    console.log(`[Service-WS] Service connected: ${serviceId}`);

    // Mark as alive for ping/pong
    ws.isAlive = true;
    ws.isService = true;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    // Track connection
    serviceConnections.set(serviceId, ws);

    // Subscribe to service-specific request channels
    // For imagegen, this is 'imagegen:requests'
    const requestChannel = `${serviceId}:requests`;
    const unsubRequests = eventBus.subscribe(requestChannel, (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        console.log(`[Service-WS] Forwarding request to ${serviceId}:`, event.type);
        ws.send(JSON.stringify(event));
      }
    });

    // Handle incoming messages from service (progress, completion, errors)
    ws.on("message", (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        console.log(`[Service-WS] Received from ${serviceId}:`, parsed.type);

        // Forward to appropriate channel (e.g., imagegen:abc123:progress)
        if (parsed.channel) {
          eventBus.publish(parsed.channel, {
            id: `${parsed.type.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: parsed.type,
            channel: parsed.channel,
            timestamp: Date.now(),
            source: { type: "service" as const, id: serviceId },
            payload: parsed.payload,
          });
        }
      } catch (err) {
        console.error("[Service-WS] Message handling error:", err);
      }
    });

    // Cleanup on close
    ws.on("close", (code) => {
      console.log(`[Service-WS] Service disconnected: ${serviceId} (code=${code})`);
      unsubRequests();
      serviceConnections.delete(serviceId);
    });

    ws.on("error", (err) => {
      console.error(`[Service-WS] Error for ${serviceId}:`, err);
    });
  }

  // Game WebSocket connection handler
  // The sessionId param may be either a session ID or a packId (for world generation)
  async function handleGameWebSocketConnection(
    ws: ExtendedWebSocket,
    sessionId: string,
    role: ConnectionRole = "shared",
    actorId?: string
  ) {
    console.log(
      `[Game-WS] Client connected: id=${sessionId} role=${role} actorId=${actorId ?? "none"}`
    );

    // Mark as alive for ping/pong and store connection metadata
    ws.isAlive = true;
    ws.role = role;
    ws.actorId = actorId;
    ws.sessionId = sessionId;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    // Track connection with role-based routing
    if (!sessionConnections.has(sessionId)) {
      sessionConnections.set(sessionId, createSessionConnections());
    }
    addConnection(sessionConnections.get(sessionId)!, ws, role, actorId);

    // Look up session to get worldPackId for channel subscriptions
    // Always subscribe to both session AND worldGen channels to handle
    // race conditions where the WS connects before DB rows are committed.
    let worldPackId: string | null = sessionId;

    try {
      const db = getDb(DB_PATH);
      const sessionMeta = getSessionMeta(db, sessionId);

      if (sessionMeta?.world_pack_id) {
        worldPackId = sessionMeta.world_pack_id;
        console.log(`[Game-WS] Session ${sessionId}, worldPackId: ${worldPackId}`);
      } else {
        console.log(`[Game-WS] ID ${sessionId}, no session meta — subscribing to all channels`);
      }
    } catch (err) {
      console.warn("[Game-WS] Could not look up session/world:", err);
    }

    // Always subscribe to session state events — the session may be created
    // after the WebSocket connects (race condition with session creation)
    const unsubState = eventBus.subscribe(Channels.state(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Subscribe to worldGen with the correct packId
    // For world gen connections, use the packId directly
    // For session connections, use the looked-up worldPackId
    const worldGenChannel = worldPackId ? Channels.worldGen(worldPackId) : null;
    console.log(`[Game-WS] Subscribing to worldGen channel: ${worldGenChannel}`);

    const unsubWorldGen = worldPackId
      ? eventBus.subscribe(Channels.worldGen(worldPackId), (event) => {
          console.log(`[Game-WS] Received worldGen event: ${event.type}`);
          if (ws.readyState === WebSocket.OPEN) {
            console.log(`[Game-WS] Forwarding to WebSocket: ${event.type}`);
            ws.send(JSON.stringify(event));
          } else {
            console.log(`[Game-WS] WebSocket not open (state: ${ws.readyState})`);
          }
        })
      : () => {}; // No-op if no worldPackId

    const unsubChat = eventBus.subscribe(Channels.chat(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Subscribe to interrupt channel for action round events
    const unsubInterrupt = eventBus.subscribe(Channels.interrupt(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Subscribe to game event channels so tool emitters reach WS clients
    // These channels are used by @mythxengine/tools emitters (emitDiceRolled,
    // emitCharacterUpdated, emitCombatEvent, etc.) and the narrator service.
    const forwardToWs = (event: BusEvent) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    };

    // Always subscribe to game channels — harmless if unused
    const gameChannelUnsubs = [
      eventBus.subscribe(Channels.agent(sessionId), forwardToWs),
      eventBus.subscribe(Channels.dice(sessionId), forwardToWs),
      eventBus.subscribe(`session:${sessionId}:character`, forwardToWs),
      eventBus.subscribe(`session:${sessionId}:combat`, forwardToWs),
      eventBus.subscribe(`session:${sessionId}:gm`, forwardToWs),
      eventBus.subscribe(`session:${sessionId}:inventory`, forwardToWs),
      eventBus.subscribe(Channels.connection(sessionId), forwardToWs),
    ];

    // Subscribe to image generation progress events using pattern matching
    // Pattern: imagegen:*:progress - forward all events, client filters by requestId
    const unsubImageGen = eventBus.psubscribe("imagegen:*:progress", (_channel, event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Handle incoming messages from client
    ws.on("message", (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        const result = ClientMessageSchema.safeParse(parsed);

        if (!result.success) {
          console.warn("[Game-WS] Invalid message format:", result.error.message);
          return;
        }

        const message = result.data;
        console.log(`[Game-WS] Received message from ${sessionId}:`, message.type);

        // Only allow publishing to specific client-safe channels (security)
        // Clients can only publish to chat, interrupt, action, and imagegen requests
        if (message.channel) {
          const allowedChannels = [
            Channels.chat(sessionId),
            `session:${sessionId}:interrupt`,
            `session:${sessionId}:action`,
            Channels.imageGenRequests(), // Allow image generation requests
          ];
          const isAllowed = allowedChannels.includes(message.channel);

          if (!isAllowed) {
            console.warn(`[Game-WS] Blocked publish to unauthorized channel: ${message.channel}`);
            return;
          }

          eventBus.publish(message.channel, {
            id: `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: message.type,
            channel: message.channel,
            timestamp: Date.now(),
            source: { type: "client", role, actorId },
            sessionId,
            payload: message.payload,
          });
        }
      } catch (err) {
        console.error("[Game-WS] Message handling error:", err);
      }
    });

    // Cleanup on close
    ws.on("close", (code, reason) => {
      console.log(
        `[Game-WS] Connection closed: code=${code} reason=${reason?.toString()} role=${role}`
      );
      unsubState();
      unsubWorldGen();
      unsubChat();
      unsubInterrupt();
      gameChannelUnsubs.forEach((unsub) => unsub());
      unsubImageGen();

      const connections = sessionConnections.get(sessionId);
      if (connections) {
        removeConnection(connections, ws);
        if (!hasConnections(connections)) {
          sessionConnections.delete(sessionId);
        }
      }
    });

    ws.on("error", (err) => {
      console.error("[Game-WS] Error:", err);
    });
  }

  // Ping interval to keep connections alive
  const pingInterval = setInterval(() => {
    for (const ws of wss.clients) {
      const extWs = ws as ExtendedWebSocket;
      if (extWs.isAlive === false) {
        console.log("[Game-WS] Terminating inactive connection");
        extWs.terminate();
        continue;
      }
      extWs.isAlive = false;
      extWs.ping();
    }
  }, 30000);

  wss.on("close", () => {
    clearInterval(pingInterval);
  });

  // Graceful shutdown
  const shutdown = async () => {
    console.log("[Server] Shutting down...");

    clearInterval(pingInterval);

    // Stop game loop service
    stopGameLoop();

    // Stop imagegen handler
    stopImageGen();

    // Stop gameplay event sink + flush any pending reward reconciles
    // before the bus closes (otherwise the last 30s of reward signals
    // would never land on disk).
    gameplaySink.stop();
    rewardReconciler.flush();
    rewardReconciler.stop();

    // Close all WebSocket connections
    wss.clients.forEach((ws) => {
      ws.close(1001, "Server shutting down");
    });

    // Close event bus
    await closeEventBus();

    // Close HTTP server
    server.close(() => {
      console.log("[Server] HTTP server closed");
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  // Start server
  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
    console.log(`> WebSocket server listening on ws://${hostname}:${port}`);
    console.log(`> Database: ${DB_PATH}`);
  });
});
