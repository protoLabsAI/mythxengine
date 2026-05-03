/**
 * Layout Components
 *
 * Reusable layout compositions for the 16-bit RPG game interface.
 * These follow the design system standards documented in Storybook.
 */

export { GameViewport, viewportPresets } from "./GameViewport";
export type { GameViewportProps } from "./GameViewport";

export { ScreenFrame } from "./ScreenFrame";
export type { ScreenFrameProps, ScreenEffect } from "./ScreenFrame";

export { SplitLayout } from "./SplitLayout";
export type { SplitLayoutProps } from "./SplitLayout";

export { GameSessionLayout } from "./GameSessionLayout";
export type { GameSessionLayoutProps } from "./GameSessionLayout";

export { GameMenuLayout } from "./GameMenuLayout";
export type { GameMenuLayoutProps } from "./GameMenuLayout";

export { PageHeader } from "./PageHeader";
export type { PageHeaderProps, NavLink } from "./PageHeader";

export { AppShell } from "./AppShell";
export type { AppShellProps } from "./AppShell";

export { AppBar } from "./AppBar";
export type { AppBarProps, BreadcrumbSegment } from "./AppBar";
