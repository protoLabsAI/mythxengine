"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Lightweight context that lets `SourcebookPage.ImageSlot` (and any
 * other entity-image surface) know whether the user can click an image
 * to open the edit modal.
 *
 * - Provider mounted by the editor (WorldBrowser) wires up
 *   `openEditModal()` to its `EntityImageEditModal` open-state setter
 * - Consumers (ImageSlot, page components) call `useEntityImageEdit()`
 *   which returns the callback or `null` when no provider is mounted
 *   (eg. storybook, session play) — so the same components stay
 *   click-static in non-editing contexts
 *
 * Only one image is editable at a time per render tree; the provider's
 * caller already knows which entity (entityType + entityId) is in
 * focus from its own selection state, so the callback takes no args.
 */
type OpenEditModal = () => void;

const EntityImageEditContext = createContext<OpenEditModal | null>(null);

export interface EntityImageEditProviderProps {
  /**
   * Callback that opens the edit modal for the currently focused
   * entity. Pass `null` to disable editing in this subtree (eg. while
   * the entity is loading or the type has no canonical image role).
   */
  openEditModal: OpenEditModal | null;
  children: ReactNode;
}

export function EntityImageEditProvider({ openEditModal, children }: EntityImageEditProviderProps) {
  return (
    <EntityImageEditContext.Provider value={openEditModal}>
      {children}
    </EntityImageEditContext.Provider>
  );
}

/**
 * Returns the openEditModal callback when an EntityImageEditProvider is
 * mounted above and editing is enabled, or `null` otherwise. Components
 * can use the null check to gate edit affordances (hover overlay,
 * keyboard handlers, cursor change) without conditionally rendering.
 */
export function useEntityImageEdit(): OpenEditModal | null {
  return useContext(EntityImageEditContext);
}
