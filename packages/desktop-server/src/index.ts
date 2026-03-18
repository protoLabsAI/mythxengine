/**
 * @mythxengine/desktop-server
 *
 * Express API server for the Electron desktop app.
 * Replaces Next.js + Payload CMS with direct file I/O via @rpg-mcp/storage
 * and Anthropic SDK for AI chat.
 */

export { createDesktopServer, type DesktopServerOptions } from "./server.js";
