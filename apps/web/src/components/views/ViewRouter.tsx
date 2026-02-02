"use client";

import { GMView } from "./GMView";
import { PlayerView } from "./PlayerView";
import { SharedView } from "./SharedView";

/**
 * User role types
 */
export type UserRole = "gm" | "player" | "shared";

/**
 * Props for ViewRouter component
 */
export interface ViewRouterProps {
  /** Current user's view role (renamed from 'role' to avoid ARIA collision) */
  viewRole: UserRole;
  /** Session ID */
  sessionId: string;
  /** World pack ID for agent context */
  worldId?: string;
  /** Player's character ID (for player role) */
  characterId?: string;
  /** Chat/narrative component to pass to views */
  chatComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ViewRouter - Routes to the appropriate view based on role
 *
 * Selects GM, Player, or Shared view based on user role.
 *
 * @example
 * ```tsx
 * <ViewRouter
 *   viewRole={currentUserRole}
 *   sessionId={sessionId}
 *   characterId={assignedCharacterId}
 *   chatComponent={<ChatInterface />}
 * />
 * ```
 */
export function ViewRouter({
  viewRole,
  sessionId,
  worldId,
  characterId,
  chatComponent,
  className,
}: ViewRouterProps) {
  switch (viewRole) {
    case "gm":
      return (
        <GMView
          sessionId={sessionId}
          worldId={worldId}
          chatComponent={chatComponent}
          className={className}
        />
      );

    case "player":
      return (
        <PlayerView
          sessionId={sessionId}
          worldId={worldId}
          characterId={characterId}
          chatComponent={chatComponent}
          className={className}
        />
      );

    case "shared":
      return (
        <SharedView
          sessionId={sessionId}
          narrativeComponent={chatComponent}
          className={className}
        />
      );

    default:
      // Fallback to shared view for unknown roles
      return (
        <SharedView
          sessionId={sessionId}
          narrativeComponent={chatComponent}
          className={className}
        />
      );
  }
}

/**
 * Helper to determine role from URL or context
 */
export function getRoleFromPath(pathname: string): UserRole {
  if (pathname.includes("/gm/")) return "gm";
  if (pathname.includes("/player/")) return "player";
  if (pathname.includes("/shared/")) return "shared";
  return "shared"; // Default to shared/spectator
}
