/**
 * Icon System
 *
 * Exports the icon registry, utilities, and the built-in icon catalogs.
 *
 * The built-in catalogs (UI / condition / genre / item) are registered lazily on
 * first registry read — no import-order or side-effect requirements, and
 * safe under aggressive tree-shaking. Call `registerDefaultIcons()` to
 * force eager registration if you need it.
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
  registerDefaultIcons,
} from "./icon-registry.js";

// Built-in icon catalogs (pure data modules — registered lazily by the registry)
export * from "./ui-icons.js";
export * from "./condition-icons.js";
export * from "./genre-icons.js";
export * from "./item-icons.js";
