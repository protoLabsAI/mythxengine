/**
 * Time Tools
 *
 * Tools for game time tracking and deadline management.
 */

export {
  getTimeTool,
  type GetTimeInput,
  type GetTimeOutput,
  type DeadlineStatus,
} from "./get-time.js";

export {
  advanceTimeTool,
  type AdvanceTimeInput,
  type AdvanceTimeOutput,
  type TimeSnapshot,
  type ExpiredDeadline,
  type ApproachingDeadline,
  type ExpiredCondition,
} from "./advance-time.js";

import { getTimeTool } from "./get-time.js";
import { advanceTimeTool } from "./advance-time.js";

/**
 * All time tools
 */
export const timeTools = [getTimeTool, advanceTimeTool];
