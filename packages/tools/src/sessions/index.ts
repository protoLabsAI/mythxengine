/**
 * Session Tools
 *
 * Tools for listing, creating, and loading game sessions.
 */

export { listSessionsTool, type SessionSummary, type ListSessionsOutput } from "./list-sessions.js";
export { createSessionTool, type CreateSessionOutput } from "./create-session.js";
export { loadSessionTool, type LoadSessionOutput } from "./load-session.js";

import { listSessionsTool } from "./list-sessions.js";
import { createSessionTool } from "./create-session.js";
import { loadSessionTool } from "./load-session.js";

/**
 * All session tools
 */
export const sessionTools = [
  listSessionsTool,
  createSessionTool,
  loadSessionTool,
];
