/**
 * Role-based view component exports
 *
 * Different views for different user roles in the game session.
 */

// Views
export { GMView, type GMViewProps } from "./GMView";
export { PlayerView, type PlayerViewProps } from "./PlayerView";
export { SharedView, type SharedViewProps } from "./SharedView";

// Router
export {
  ViewRouter,
  getRoleFromPath,
  type ViewRouterProps,
  type UserRole,
} from "./ViewRouter";
