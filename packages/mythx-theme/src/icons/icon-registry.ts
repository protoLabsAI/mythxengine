/**
 * Icon Registry
 *
 * Central registry for all icons in the design system.
 * Icons can be SVG components, sprite references, or emoji fallbacks.
 */

import type { ComponentType, SVGProps } from "react";
import { uiIconDefinitions } from "./ui-icons.js";
import { conditionIconDefinitions } from "./condition-icons.js";
import { genreIconDefinitions } from "./genre-icons.js";
import { itemIconDefinitions } from "./item-icons.js";

/**
 * Icon size presets - all integer multiples of 8px for pixel-perfect rendering
 */
export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";

export const iconSizeMap: Record<IconSize, number> = {
  xs: 16, // Inline text, badges
  sm: 24, // Default UI chrome
  md: 32, // Buttons, cards
  lg: 48, // Featured items
  xl: 64, // Portraits, hero
} as const;

/**
 * Icon categories for organization and filtering
 */
export type IconCategory = "ui" | "condition" | "item" | "genre";

/**
 * Sprite reference for PNG-based icons
 */
export interface SpriteRef {
  sheet: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/**
 * SVG component type for icon components
 */
export type IconSvgComponent = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Definition for a single icon in the registry
 */
export interface IconDefinition {
  /** Display name of the icon */
  name: string;
  /** Category for grouping */
  category: IconCategory;
  /** SVG React component (preferred for UI icons) */
  svg?: IconSvgComponent;
  /** PNG sprite reference (for game-specific icons) */
  sprite?: SpriteRef;
  /** Emoji fallback (always defined) */
  emoji: string;
}

/**
 * The central icon registry
 */
const registry: Map<string, IconDefinition> = new Map();

/**
 * Lazily register the built-in icon catalogs (UI, condition, genre, item).
 *
 * Registration used to happen as a module side effect in each icon file,
 * which broke under `"sideEffects": false` — a strict bundler could drop
 * the registrations and every `<Icon>` fell back to "?". Instead, every
 * registry read calls this first, so the defaults are guaranteed to be
 * present the moment anything looks an icon up, while the icon modules
 * stay pure and tree-shakeable.
 *
 * Defaults never clobber existing entries, so custom overrides registered
 * via `registerIcon`/`registerIcons` always win regardless of ordering.
 */
let defaultsRegistered = false;

function ensureDefaultIcons(): void {
  if (defaultsRegistered) return;
  defaultsRegistered = true;
  for (const definitions of [
    uiIconDefinitions,
    conditionIconDefinitions,
    genreIconDefinitions,
    itemIconDefinitions,
  ]) {
    for (const [id, definition] of Object.entries(definitions)) {
      if (!registry.has(id)) {
        registry.set(id, definition);
      }
    }
  }
}

/**
 * Eagerly register the built-in icon catalogs. Optional — every registry
 * read triggers registration automatically — but useful for warmup paths
 * or asserting registry state in tests.
 */
export function registerDefaultIcons(): void {
  ensureDefaultIcons();
}

/**
 * Register an icon in the registry
 */
export function registerIcon(id: string, definition: IconDefinition): void {
  registry.set(id, definition);
}

/**
 * Register multiple icons at once
 */
export function registerIcons(icons: Record<string, IconDefinition>): void {
  for (const [id, definition] of Object.entries(icons)) {
    registry.set(id, definition);
  }
}

/**
 * Get an icon by ID
 */
export function getIcon(id: string): IconDefinition | undefined {
  ensureDefaultIcons();
  return registry.get(id);
}

/**
 * Get all icons in a category
 */
export function getIconsByCategory(category: IconCategory): IconDefinition[] {
  ensureDefaultIcons();
  return Array.from(registry.values()).filter((icon) => icon.category === category);
}

/**
 * Get all icon IDs in a category
 */
export function getIconIdsByCategory(category: IconCategory): string[] {
  ensureDefaultIcons();
  return Array.from(registry.entries())
    .filter(([, icon]) => icon.category === category)
    .map(([id]) => id);
}

/**
 * Get all registered icon IDs
 */
export function getAllIconIds(): string[] {
  ensureDefaultIcons();
  return Array.from(registry.keys());
}

/**
 * Check if an icon exists in the registry
 */
export function hasIcon(id: string): boolean {
  ensureDefaultIcons();
  return registry.has(id);
}

/**
 * Get the emoji fallback for an icon
 */
export function getIconEmoji(id: string): string {
  ensureDefaultIcons();
  return registry.get(id)?.emoji ?? "?";
}
