/**
 * Desktop Server
 *
 * Express app factory with WebSocket support.
 * Runs in-process within Electron main (no child process).
 */

import { createServer, type Server } from "http";
import express from "express";
import { createStorageRoot, type StorageRoot } from "@rpg-mcp/storage";
import { MemoryEventBus } from "./lib/event-bus.js";
import { createStorageToolContext } from "./lib/storage-tool-context.js";
import { createChatRouter } from "./routes/chat.js";
import { createSessionsRouter } from "./routes/sessions.js";
import { createWorldsRouter } from "./routes/worlds.js";
import { createToolsRouter } from "./routes/tools.js";
import { setupGameWebSocket } from "./ws/game.js";

export interface DesktopServerOptions {
  /** Data directory for file-based storage (sessions, worlds, config) */
  dataDir: string;
  /** Port to listen on (0 = auto-assign) */
  port?: number;
  /** Optional: set ANTHROPIC_API_KEY before server starts */
  anthropicApiKey?: string;
}

export interface DesktopServer {
  /** HTTP server instance */
  server: Server;
  /** Express app */
  app: express.Express;
  /** Storage root for direct access */
  storage: StorageRoot;
  /** Event bus for real-time events */
  eventBus: MemoryEventBus;
  /** The port the server is actually listening on */
  port: number;
  /** URL the server is accessible at */
  url: string;
  /** Graceful shutdown */
  close: () => Promise<void>;
}

/**
 * Create and start the desktop Express server with WebSocket support.
 *
 * Returns a handle with the server, port, URL, and close function.
 */
export function createDesktopServer(options: DesktopServerOptions): Promise<DesktopServer> {
  const { dataDir, port = 0, anthropicApiKey } = options;

  // Set API key in env if provided
  if (anthropicApiKey) {
    process.env.ANTHROPIC_API_KEY = anthropicApiKey;
  }

  return new Promise((resolve, reject) => {
    try {
      // Initialize storage
      const storage = createStorageRoot(dataDir);
      const eventBus = new MemoryEventBus();
      const toolContext = createStorageToolContext(storage, eventBus);

      // Create Express app
      const app = express();
      app.use(express.json({ limit: "50mb" }));

      // CORS for Vite dev server
      app.use((_req, res, next) => {
        res.header("Access-Control-Allow-Origin", "*");
        res.header(
          "Access-Control-Allow-Headers",
          "Origin, X-Requested-With, Content-Type, Accept"
        );
        res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        if (_req.method === "OPTIONS") {
          res.sendStatus(200);
          return;
        }
        next();
      });

      // Mount routes
      app.use("/api", createChatRouter(toolContext));
      app.use("/api", createSessionsRouter(storage));
      app.use("/api", createWorldsRouter(storage));
      app.use("/api", createToolsRouter(toolContext));

      // Health check
      app.get("/api/health", (_req, res) => {
        res.json({ status: "ok", dataDir });
      });

      // Create HTTP server
      const server = createServer(app);

      // Setup WebSocket
      const ws = setupGameWebSocket(server, eventBus, storage);

      // Start listening
      server.listen(port, () => {
        const addr = server.address();
        const actualPort = typeof addr === "object" && addr ? addr.port : port;
        const url = `http://localhost:${actualPort}`;

        console.log(`[DesktopServer] Ready on ${url}`);
        console.log(`[DesktopServer] Data dir: ${dataDir}`);

        resolve({
          server,
          app,
          storage,
          eventBus,
          port: actualPort,
          url,
          close: async () => {
            console.log("[DesktopServer] Shutting down...");
            ws.close();
            eventBus.close();

            return new Promise<void>((resolveClose) => {
              server.close(() => {
                console.log("[DesktopServer] Closed");
                resolveClose();
              });
            });
          },
        });
      });

      server.on("error", reject);
    } catch (err) {
      reject(err);
    }
  });
}
