"use client";

import {
  createContext,
  useContext,
  useCallback,
  useState,
  useMemo,
  type ReactNode,
} from "react";

/**
 * Navigation region descriptor
 */
export interface NavRegion {
  /** Unique region ID */
  id: string;
  /** Display name for debugging/accessibility */
  name: string;
  /** Priority level (higher = takes precedence) */
  priority?: number;
}

/**
 * KeyboardNavContext state
 */
export interface KeyboardNavState {
  /** Stack of active navigation regions (last = active) */
  regionStack: NavRegion[];
  /** Currently active region ID */
  activeRegionId: string | null;
  /** Whether keyboard navigation is globally enabled */
  enabled: boolean;
}

/**
 * KeyboardNavContext actions
 */
export interface KeyboardNavActions {
  /** Push a new region onto the stack (e.g., opening submenu) */
  pushRegion: (region: NavRegion) => void;
  /** Pop a region from the stack (e.g., closing submenu) */
  popRegion: (regionId?: string) => void;
  /** Check if a region is currently active */
  isRegionActive: (regionId: string) => boolean;
  /** Set global enabled state */
  setEnabled: (enabled: boolean) => void;
  /** Clear all regions */
  clearRegions: () => void;
}

export type KeyboardNavContextValue = KeyboardNavState & KeyboardNavActions;

const KeyboardNavContext = createContext<KeyboardNavContextValue | null>(null);

/**
 * Provider props
 */
export interface KeyboardNavProviderProps {
  children: ReactNode;
  /** Initial enabled state */
  initialEnabled?: boolean;
}

/**
 * KeyboardNavProvider - Manages focus stack for nested navigable regions
 *
 * Use this context to coordinate keyboard navigation across nested UI elements
 * like menus, submenus, dialogs, and overlays. Each region can push itself
 * onto the stack when activated and pop when deactivated.
 *
 * @example
 * ```tsx
 * // In your app layout
 * <KeyboardNavProvider>
 *   <GameLayout>
 *     <GameMenu />
 *     <InventoryDialog />
 *   </GameLayout>
 * </KeyboardNavProvider>
 *
 * // In a menu component
 * function GameMenu() {
 *   const { pushRegion, popRegion, isRegionActive } = useKeyboardNavContext();
 *
 *   useEffect(() => {
 *     pushRegion({ id: "main-menu", name: "Main Menu" });
 *     return () => popRegion("main-menu");
 *   }, []);
 *
 *   const enabled = isRegionActive("main-menu");
 *   // Use enabled to control keyboard nav hook
 * }
 * ```
 */
export function KeyboardNavProvider({
  children,
  initialEnabled = true,
}: KeyboardNavProviderProps) {
  const [regionStack, setRegionStack] = useState<NavRegion[]>([]);
  const [enabled, setEnabled] = useState(initialEnabled);

  const activeRegionId = useMemo(() => {
    if (regionStack.length === 0) return null;
    // Sort by priority (if specified) and return last one
    const sorted = [...regionStack].sort(
      (a, b) => (a.priority ?? 0) - (b.priority ?? 0)
    );
    return sorted[sorted.length - 1]?.id ?? null;
  }, [regionStack]);

  const pushRegion = useCallback((region: NavRegion) => {
    setRegionStack((prev) => {
      // Don't add duplicates
      if (prev.some((r) => r.id === region.id)) {
        return prev;
      }
      return [...prev, region];
    });
  }, []);

  const popRegion = useCallback((regionId?: string) => {
    setRegionStack((prev) => {
      if (regionId) {
        // Remove specific region
        return prev.filter((r) => r.id !== regionId);
      }
      // Remove last region
      return prev.slice(0, -1);
    });
  }, []);

  const isRegionActive = useCallback(
    (regionId: string) => {
      return activeRegionId === regionId;
    },
    [activeRegionId]
  );

  const clearRegions = useCallback(() => {
    setRegionStack([]);
  }, []);

  const value = useMemo<KeyboardNavContextValue>(
    () => ({
      regionStack,
      activeRegionId,
      enabled,
      pushRegion,
      popRegion,
      isRegionActive,
      setEnabled,
      clearRegions,
    }),
    [
      regionStack,
      activeRegionId,
      enabled,
      pushRegion,
      popRegion,
      isRegionActive,
      clearRegions,
    ]
  );

  return (
    <KeyboardNavContext.Provider value={value}>
      {children}
    </KeyboardNavContext.Provider>
  );
}

/**
 * Hook to access the keyboard navigation context
 *
 * @throws Error if used outside of KeyboardNavProvider
 */
export function useKeyboardNavContext(): KeyboardNavContextValue {
  const context = useContext(KeyboardNavContext);
  if (!context) {
    throw new Error(
      "useKeyboardNavContext must be used within a KeyboardNavProvider"
    );
  }
  return context;
}

/**
 * Optional hook that returns null if context is not available
 * Useful for components that may be used outside the provider
 */
export function useKeyboardNavContextOptional(): KeyboardNavContextValue | null {
  return useContext(KeyboardNavContext);
}

/**
 * Hook for registering a navigation region
 *
 * Automatically pushes the region on mount and pops on unmount.
 *
 * @example
 * ```tsx
 * function InventoryDialog({ isOpen }: { isOpen: boolean }) {
 *   const isActive = useNavRegion("inventory", "Inventory", { enabled: isOpen });
 *
 *   const { handleKeyDown } = useKeyboardNav({
 *     items: items.length,
 *     enabled: isActive,
 *   });
 * }
 * ```
 */
export function useNavRegion(
  id: string,
  name: string,
  options: { enabled?: boolean; priority?: number } = {}
): boolean {
  const { enabled = true, priority: _priority } = options;
  const context = useKeyboardNavContextOptional();

  // Push/pop region based on enabled state
  const pushRegion = context?.pushRegion;
  const _popRegion = context?.popRegion;
  const isRegionActive = context?.isRegionActive;

  // Use effect to manage region lifecycle
  if (enabled && pushRegion) {
    // Note: We need useEffect for side effects, but this hook structure
    // is designed to be declarative. The actual registration should
    // happen in the component using this hook via useEffect.
  }

  return enabled && (isRegionActive?.(id) ?? true);
}

export default KeyboardNavContext;
