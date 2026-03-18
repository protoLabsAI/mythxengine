/**
 * WebSocket Game Handler
 *
 * Handles /ws/game/:sessionId connections for real-time game events.
 * Simplified from apps/web/server.ts — no Payload lookups, no service WS.
 */

import { WebSocketServer, WebSocket, type RawData } from "ws";
import type { Server } from "http";
import { z } from "zod";
import type { StorageRoot } from "@rpg-mcp/storage";
import { MemoryEventBus, Channels } from "../lib/event-bus.js";

type ConnectionRole = "gm" | "player" | "shared";

interface ExtendedWebSocket extends WebSocket {
  isAlive?: boolean;
  role?: ConnectionRole;
  actorId?: string;
  sessionId?: string;
}

interface SessionConnections {
  gm: Set<ExtendedWebSocket>;
  players: Map<string, ExtendedWebSocket>;
  shared: Set<ExtendedWebSocket>;
}

const ClientMessageSchema = z.object({
  type: z.string(),
  channel: z.string().optional(),
  payload: z.unknown().optional(),
});

function parseConnectionParams(url: string): {
  role: ConnectionRole;
  actorId?: string;
} {
  try {
    const queryStart = url.indexOf("?");
    if (queryStart === -1) return { role: "shared" };

    const params = new URLSearchParams(url.slice(queryStart + 1));
    const roleParam = params.get("role");
    const actorIdParam = params.get("actorId");
    const actorId = actorIdParam && actorIdParam.trim() !== "" ? actorIdParam : undefined;

    let role: ConnectionRole = "shared";
    if (roleParam === "gm" || roleParam === "player" || roleParam === "shared") {
      role = roleParam;
    }

    return { role, actorId };
  } catch {
    return { role: "shared" };
  }
}

function createSessionConnections(): SessionConnections {
  return { gm: new Set(), players: new Map(), shared: new Set() };
}

function addConnection(
  connections: SessionConnections,
  ws: ExtendedWebSocket,
  role: ConnectionRole,
  actorId?: string
): void {
  switch (role) {
    case "gm":
      connections.gm.add(ws);
      break;
    case "player":
      if (actorId) {
        const existing = connections.players.get(actorId);
        if (existing && existing !== ws) {
          try {
            existing.close(1000, "Replaced by new connection");
          } catch {
            try {
              existing.terminate();
            } catch {
              /* ignore */
            }
          }
        }
        connections.players.set(actorId, ws);
      } else {
        connections.shared.add(ws);
      }
      break;
    case "shared":
    default:
      connections.shared.add(ws);
      break;
  }
}

function removeConnection(connections: SessionConnections, ws: ExtendedWebSocket): void {
  connections.gm.delete(ws);
  connections.shared.delete(ws);
  for (const [actorId, socket] of connections.players) {
    if (socket === ws) {
      connections.players.delete(actorId);
      break;
    }
  }
}

function hasConnections(connections: SessionConnections): boolean {
  return connections.gm.size > 0 || connections.players.size > 0 || connections.shared.size > 0;
}

export function setupGameWebSocket(
  server: Server,
  eventBus: MemoryEventBus,
  storage: StorageRoot
): { wss: WebSocketServer; close: () => void } {
  const wss = new WebSocketServer({ noServer: true });
  const sessionConnectionsMap = new Map<string, SessionConnections>();

  // Handle HTTP upgrade
  server.on("upgrade", (req, socket, head) => {
    const url = req.url || "";
    const pathname = url.split("?")[0];

    // Match /ws/game/:sessionId
    const match = pathname.match(/^\/ws\/game\/([^/?]+)/);
    if (!match) {
      // Not our route — don't destroy (could be HMR in dev)
      return;
    }

    const sessionId = match[1];
    const { role, actorId } = parseConnectionParams(url);

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
      handleConnection(ws as ExtendedWebSocket, sessionId, role, actorId);
    });
  });

  function handleConnection(
    ws: ExtendedWebSocket,
    sessionId: string,
    role: ConnectionRole,
    actorId?: string
  ) {
    console.log(
      `[Game-WS] Client connected: id=${sessionId} role=${role} actorId=${actorId ?? "none"}`
    );

    ws.isAlive = true;
    ws.role = role;
    ws.actorId = actorId;
    ws.sessionId = sessionId;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    // Track connection
    if (!sessionConnectionsMap.has(sessionId)) {
      sessionConnectionsMap.set(sessionId, createSessionConnections());
    }
    addConnection(sessionConnectionsMap.get(sessionId)!, ws, role, actorId);

    // Look up worldPackId for channel subscriptions
    let worldPackId: string | null = null;

    // Fire async lookup but don't block
    (async () => {
      try {
        const state = await storage.sessions.get(sessionId);
        if (state?.worldPackId) {
          worldPackId = state.worldPackId;
          // Subscribe to world gen channel
          const unsubWg = eventBus.subscribe(Channels.worldGen(worldPackId), (event) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(event));
            }
          });
          ws.on("close", () => unsubWg());
        }
      } catch (err) {
        console.warn("[Game-WS] Could not look up session:", err);
      }
    })();

    // Subscribe to session channels
    const unsubState = eventBus.subscribe(Channels.state(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    const unsubChat = eventBus.subscribe(Channels.chat(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    const unsubDice = eventBus.subscribe(Channels.dice(sessionId), (event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    const unsubImageGen = eventBus.psubscribe("imagegen:*:progress", (_channel, event) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    // Handle incoming messages from client
    ws.on("message", (data: RawData) => {
      try {
        const parsed = JSON.parse(data.toString());
        const result = ClientMessageSchema.safeParse(parsed);

        if (!result.success) {
          console.warn("[Game-WS] Invalid message format");
          return;
        }

        const message = result.data;

        if (message.channel) {
          const allowedChannels = [
            Channels.chat(sessionId),
            `session:${sessionId}:interrupt`,
            `session:${sessionId}:action`,
            Channels.imageGenRequests(),
          ];

          if (!allowedChannels.includes(message.channel)) {
            console.warn(`[Game-WS] Blocked publish to unauthorized channel: ${message.channel}`);
            return;
          }

          eventBus.publish(message.channel, {
            id: `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: message.type,
            channel: message.channel,
            timestamp: Date.now(),
            source: { type: "system" as const, id: `client:${role}:${actorId ?? "anon"}` },
            sessionId,
            payload: message.payload,
          });
        }
      } catch (err) {
        console.error("[Game-WS] Message handling error:", err);
      }
    });

    // Cleanup on close
    ws.on("close", (code) => {
      console.log(`[Game-WS] Connection closed: code=${code} role=${role}`);
      unsubState();
      unsubChat();
      unsubDice();
      unsubImageGen();

      const connections = sessionConnectionsMap.get(sessionId);
      if (connections) {
        removeConnection(connections, ws);
        if (!hasConnections(connections)) {
          sessionConnectionsMap.delete(sessionId);
        }
      }
    });

    ws.on("error", (err) => {
      console.error("[Game-WS] Error:", err);
    });
  }

  // Ping interval
  const pingInterval = setInterval(() => {
    for (const ws of wss.clients) {
      const extWs = ws as ExtendedWebSocket;
      if (extWs.isAlive === false) {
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

  function close() {
    clearInterval(pingInterval);
    wss.clients.forEach((ws) => {
      ws.close(1001, "Server shutting down");
    });
    wss.close();
  }

  return { wss, close };
}
