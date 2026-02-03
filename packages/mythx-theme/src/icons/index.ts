/**
 * Icon System
 *
 * Exports icon registry, utilities, and all icon registrations.
 * Import this module to ensure all icons are registered.
 */

// Registry and types
export {
  type IconSize,
  type IconCategory,
  type IconDefinition,
  type IconSvgComponent,
  type SpriteRef,
  iconSizeMap,
  getIcon,
  getIconsByCategory,
  getIconIdsByCategory,
  getAllIconIds,
  hasIcon,
  getIconEmoji,
  registerIcon,
  registerIcons,
} from "./icon-registry.js";

// Icon registrations - import to ensure icons are registered
export * from "./ui-icons.js";
export * from "./condition-icons.js";
export * from "./genre-icons.js";
