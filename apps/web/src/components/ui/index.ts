/**
 * UI component exports
 *
 * Re-exports for primitive UI components.
 */

// Connection status indicator
export {
  ConnectionStatus,
  ConnectionStatusInline,
  type ConnectionStatusProps,
  type ConnectionState,
} from "./connection-status";

// Sidebar header
export {
  SidebarHeader,
  type SidebarHeaderProps,
} from "./sidebar-header";

// Pixel-styled tabs
export {
  PixelTabs,
  PixelTabPanel,
  type PixelTabsProps,
  type PixelTabDefinition,
} from "./pixel-tabs";

// Scroll area
export { ScrollArea, type ScrollAreaProps } from "./scroll-area";
