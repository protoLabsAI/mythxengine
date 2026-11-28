/**
 * Production-mode custom server with WebSocket support.
 *
 * The Next.js `output: "standalone"` build emits a `server.js` that
 * uses `start-server.js` internally and owns the http.Server. That
 * leaves no hook for adding our own /ws/game/<sessionId> upgrade
 * routing. So we replicate just enough of start-server to:
 *
 *   1. Initialize Next via the internal router-server.
 *   2. Create our own http.Server.
 *   3. Route HTTP via Next's requestHandler.
 *   4. Route WS upgrades — our /ws/* paths to our adapter, anything
 *      else (Next's HMR, RSC streams, etc.) to Next's upgradeHandler.
 *
 * The reason we don't reuse the dev `server.ts` is that `next()` (the
 * public factory) loads webpack on init even with dev:false, and the
 * standalone bundle doesn't include webpack as a runtime dep.
 *
 * This file is bundled to `server-ws.js` at build time via:
 *   bun build apps/web/server-prod.ts --outfile=server-ws.js
 *     --external next --external 'next/*' --external '@mythxengine/*'
 */

import "dotenv/config";

import { createServer } from "http";
import { mkdirSync } from "fs";
import { parse, fileURLToPath } from "url";
import { dirname, join } from "path";
import { z } from "zod";
import { WebSocketServer, WebSocket } from "ws";
import { getDb, getSessionMeta } from "@mythxengine/storage";

import { getEventBus, closeEventBus, Channels, type BusEvent } from "./src/server/eventBus";
import { startImageGenHandler } from "./src/server/imagegen/handler";
import { readNativeBootstrap, publishNativeReadiness } from "./src/server/native/bootstrap";
import { createNativeControlHost } from "./src/server/native/control-host";
import { createNativeLifetimeShutdown } from "./src/server/native/shutdown";
import { rejectNativeUpgrade, resolveServerBinding } from "./src/server/native/request-guard";
import { isStandaloneImageGenSessionId } from "./src/lib/imagegen-session";
import { stateEventForRole } from "./src/server/game-loop/sync";
import {
  ImageGenServiceCorrelation,
  isImageGenClientCommand,
  isImageGenEventForSession,
} from "./src/server/imagegen/ws-routing";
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

const ClientMessageSchema = z.object({
  type: z.string(),
  channel: z.string().optional(),
  payload: z.unknown().optional(),
});

const dir = dirname(fileURLToPath(import.meta.url));
const binding = resolveServerBinding({
  ...process.env,
  HOSTNAME: process.env.HOSTNAME || "127.0.0.1",
});
const { hostname, listenHost, port } = binding;
const SERVICE_AUTH_TOKEN = process.env.SERVICE_AUTH_TOKEN || "";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");

// `process.env.NODE_ENV` is typed as readonly in newer @types/node, but
// at runtime it's just a string property — Next checks it dynamically.
(process.env as Record<string, string>).NODE_ENV = "production";
process.chdir(dir);

// Pull the inlined nextConfig out of the standalone-generated server.js.
// We dynamically import it so the auto-generated config travels with the
// bundle without us needing to duplicate the (huge) config literal.
async function loadStandaloneConfig() {
  const fs = await import("fs/promises");
  const raw = await fs.readFile(join(dir, "server.js"), "utf-8");
  const m = raw.match(
    /const nextConfig = (\{[\s\S]+?\})\s+process\.env\.__NEXT_PRIVATE_STANDALONE_CONFIG/
  );
  if (!m) throw new Error("Could not extract nextConfig from server.js");
  return JSON.parse(m[1]);
}

async function main() {
  const bootstrap = await readNativeBootstrap(process.env.MYTHX_NATIVE_MODE, process.stdin);
  const nativeLifetime = bootstrap
    ? createNativeLifetimeShutdown(bootstrap.signal, () => process.exit(1))
    : undefined;
  const nativeControl = createNativeControlHost(binding, bootstrap);
  if (nativeLifetime?.stopped) return;
  // Required by Next's standalone runtime — populate before requiring next.
  const nextConfig = await loadStandaloneConfig();
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);

  // Ensure data directory exists.
  mkdirSync(DATA_DIR, { recursive: true });

  // Trigger Next's runtime side-effects.
  await import("next");

  // Use Next's internal router-server initializer (same path that
  // start-server.js takes). It returns { requestHandler, upgradeHandler }.
  const { initialize } = await import("next/dist/server/lib/router-server");
  // The router-server `initialize` signature varies across Next minor
  // versions; we pass through the standalone-runtime fields it actually
  // reads. Cast through `unknown` to avoid coupling to its internal type.
  const { requestHandler, upgradeHandler } = await initialize({
    dir,
    port,
    hostname,
    dev: false,
    minimalMode: false,
    server: undefined,
    isNodeDebugging: false,
    keepAliveTimeout: undefined,
  } as unknown as Parameters<typeof initialize>[0]);

  // Set up the event bus singleton.
  const eventBus = getEventBus();
  const stopImageGen =
    process.env.IMAGEGEN_SIDECAR !== "true" ? startImageGenHandler(eventBus) : () => {};

  // HTTP server — delegates to Next's requestHandler.
  const server = createServer(async (req, res) => {
    if (await nativeControl.handle(req, res)) return;
    try {
      await requestHandler(req, res);
    } catch (err) {
      console.error("[server] HTTP handler error:", err);
      res.statusCode = 500;
      res.end("Internal server error");
    }
  });

  // WebSocket server — bound to our http server but in noServer mode
  // so we control the upgrade routing.
  const wss = new WebSocketServer({ noServer: true });

  const sessionConnections = new Map<string, SessionConnections>();
  const serviceConnections = new Map<string, ExtendedWebSocket>();
  const imageGenServiceCorrelation = new ImageGenServiceCorrelation(() => crypto.randomUUID());

  function validateServiceToken(req: import("http").IncomingMessage): boolean {
    if (!SERVICE_AUTH_TOKEN) return false;
    // Header-only — query-string tokens leak into URLs, logs, browser
    // history, and intermediary telemetry. If a service can't set the
    // header, it shouldn't be auth'ing here.
    const authHeader = req.headers["authorization"];
    if (!authHeader) return false;
    const [scheme, token] = authHeader.split(" ");
    return scheme === "Bearer" && token === SERVICE_AUTH_TOKEN;
  }

  server.on("upgrade", (req, socket, head) => {
    if (rejectNativeUpgrade(req, socket)) return;
    const { pathname } = parse(req.url || "", true);

    // Service WS — internal services connecting in
    const serviceMatch = pathname?.match(/^\/ws\/service\/([^/]+)$/);
    if (serviceMatch) {
      const serviceId = serviceMatch[1];
      if (!validateServiceToken(req)) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        const ext = ws as ExtendedWebSocket;
        ext.isService = true;
        serviceConnections.set(serviceId, ext);
        const requestChannel = `${serviceId}:requests`;
        const unsubRequests = eventBus.subscribe(requestChannel, (event) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const serviceEvent =
            serviceId === "imagegen" ? imageGenServiceCorrelation.toService(event) : event;
          if (serviceEvent) ws.send(JSON.stringify(serviceEvent));
        });
        ws.on("close", () => {
          unsubRequests();
          serviceConnections.delete(serviceId);
        });
        ws.on("message", (data) => {
          try {
            const msg = ClientMessageSchema.parse(JSON.parse(data.toString()));
            if (msg.channel) {
              const serviceEvent = {
                id: crypto.randomUUID(),
                type: msg.type,
                channel: msg.channel,
                payload: msg.payload,
                timestamp: Date.now(),
                source: { type: "service", id: serviceId },
              } as BusEvent;
              const clientEvent =
                serviceId === "imagegen"
                  ? imageGenServiceCorrelation.fromService(serviceEvent)
                  : serviceEvent;
              if (clientEvent) eventBus.publish(clientEvent.channel, clientEvent);
            }
          } catch (err) {
            console.error(`[Service-WS:${serviceId}] message error:`, err);
          }
        });
      });
      return;
    }

    // Game WS — players/GMs connecting to a session
    const gameMatch = pathname?.match(/^\/ws\/game\/([^/]+)$/);
    if (gameMatch) {
      const sessionId = gameMatch[1];
      const params = parseConnectionParams(req.url || "");
      // The desktop server trusts the local query-string role (no host-cookie check).
      const role: ConnectionRole = (params.role as ConnectionRole) || "player";
      const actorId = params.actorId;

      // Validate session exists.
      try {
        const db = getDb(join(DATA_DIR, "mythx.db"));
        const meta = getSessionMeta(db, sessionId);
        if (!meta && !isStandaloneImageGenSessionId(sessionId)) {
          socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
          socket.destroy();
          return;
        }
      } catch {
        socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        let connections = sessionConnections.get(sessionId);
        if (!connections) {
          connections = createSessionConnections();
          sessionConnections.set(sessionId, connections);
        }
        const ext = ws as ExtendedWebSocket;
        ext.sessionId = sessionId;
        ext.role = role;
        ext.actorId = actorId;
        addConnection(connections, ext, role, actorId);
        const isStandaloneImageGen = isStandaloneImageGenSessionId(sessionId);

        // Subscribe to this session's channels and forward to the WS.
        const channels = [
          Channels.chat(sessionId),
          Channels.state(sessionId),
          Channels.interrupt(sessionId),
          Channels.agent(sessionId),
          Channels.action(sessionId),
          Channels.connection(sessionId),
          Channels.dice(sessionId),
        ];
        const unsubs = channels.map((ch) =>
          eventBus.subscribe(ch, (event) => {
            if (ws.readyState === WebSocket.OPEN) {
              try {
                // The broadcast STATE_SYNC snapshot is player-safe; a GM
                // socket gets its own snapshot with hidden characters (#1234).
                const out =
                  ch === Channels.state(sessionId)
                    ? stateEventForRole(event, role, sessionId)
                    : event;
                ws.send(JSON.stringify(out));
              } catch {
                // socket may be closing
              }
            }
          })
        );
        unsubs.push(
          eventBus.psubscribe("imagegen:*:progress", (_channel, event) => {
            if (isImageGenEventForSession(event, sessionId) && ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(JSON.stringify(event));
              } catch {
                // socket may be closing
              }
            }
          })
        );

        // Only allow the game socket to publish to channels scoped to its
        // own session. Without this check a client connected to session A
        // could publish into session B's channels just by sending a
        // different `channel` field in the message.
        // Set is widened to string so .has() accepts the user-supplied
        // channel field; the runtime check is what enforces scoping.
        const allowedChannels: Set<string> = new Set(isStandaloneImageGen ? [] : channels);

        ws.on("message", (data) => {
          try {
            const msg = ClientMessageSchema.parse(JSON.parse(data.toString()));
            if (!msg.channel) return;
            if (
              !allowedChannels.has(msg.channel) &&
              !isImageGenClientCommand(msg.type, msg.channel)
            ) {
              console.warn(
                `[Game-WS:${sessionId}] dropped publish to out-of-scope channel: ${msg.channel}`
              );
              return;
            }
            // Channel is confirmed to belong to the authenticated session.
            const safeChannel = msg.channel;
            eventBus.publish(safeChannel, {
              id: crypto.randomUUID(),
              type: msg.type,
              channel: safeChannel,
              payload: msg.payload,
              timestamp: Date.now(),
              sessionId,
              source: {
                type: "client",
                actorId: actorId ?? "anonymous",
                role,
              },
            } as BusEvent);
          } catch (err) {
            console.error(`[Game-WS:${sessionId}] message error:`, err);
          }
        });

        ws.on("close", () => {
          for (const u of unsubs) u();
          if (connections) {
            removeConnection(connections, ext);
            if (!hasConnections(connections)) sessionConnections.delete(sessionId);
          }
        });
      });
      return;
    }

    // Anything else — let Next handle it (HMR, RSC streams, etc.).
    // In production these are usually no-ops but we forward to be safe.
    upgradeHandler(req, socket, head).catch((err) => {
      console.error("[server] Next upgrade handler error:", err);
      socket.destroy();
    });
  });

  nativeLifetime?.attach(shutdownServer);
  if (nativeLifetime?.stopped) return;
  server.listen(port, listenHost, () => {
    try {
      nativeControl.activate();
      publishNativeReadiness(bootstrap, server, process.stdout, process.pid);
    } catch {
      shutdown();
      return;
    }
    console.log(`▲ Next.js + WS ready on http://${hostname}:${port}`);
  });

  // Graceful shutdown
  function shutdown() {
    nativeControl.revoke();
    if (nativeLifetime) nativeLifetime.stop();
    else shutdownServer();
  }
  function shutdownServer() {
    nativeControl.revoke();
    console.log("[server] shutting down…");
    stopImageGen();
    closeEventBus().catch(() => {});
    server.close(() => {
      nativeLifetime?.complete();
      process.exit(0);
    });
    if (!nativeLifetime) setTimeout(() => process.exit(1), 5000).unref();
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[server] fatal startup error:", err);
  process.exit(1);
});
