/**
 * UI Icons - Pixelarticons SVG-based icons for UI chrome
 *
 * These icons use inline SVG with currentColor for themeable appearance.
 */

import type { SVGProps } from "react";
import type { IconDefinition } from "./icon-registry.js";

/**
 * Create an SVG icon component from raw path data
 */
function createSvgIcon(pathData: string) {
  const SvgIcon = (props: SVGProps<SVGSVGElement>) => (
    <svg fill="none" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" {...props}>
      <path d={pathData} fill="currentColor" />
    </svg>
  );
  SvgIcon.displayName = "PixelIcon";
  return SvgIcon;
}

// SVG path data from pixelarticons
const ICON_PATHS = {
  close:
    "M5 5h2v2H5V5zm4 4H7V7h2v2zm2 2H9V9h2v2zm2 0h-2v2H9v2H7v2H5v2h2v-2h2v-2h2v-2h2v2h2v2h2v2h2v-2h-2v-2h-2v-2h-2v-2zm2-2v2h-2V9h2zm2-2v2h-2V7h2zm0 0V5h2v2h-2z",
  menu: "M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z",
  "arrow-right":
    "M11 5h2v2h-2V5zm0 12h2v2h-2v-2zm2-10h2v2h-2V7zm0 8h2v2h-2v-2zm2-6h2v2h-2V9zm0 4h2v2h-2v-2zm2-2h2v2h-2v-2zM5 11h12v2H5v-2z",
  "arrow-left":
    "M13 5h-2v2h2V5zm0 12h-2v2h2v-2zm-2-10H9v2h2V7zm0 8H9v2h2v-2zm-2-6H7v2h2V9zm0 4H7v2h2v-2zm-2-2H5v2h2v-2zm14 0H7v2h12v-2z",
  "arrow-up":
    "M11 5h2v12h-2V5zM9 9V7h2v2H9zm-2 2V9h2v2H7zm0 0H5v2h2v-2zm10-2V7h-2v2h2zm2 2V9h-2v2h2zm0 0v2h2v-2h-2z",
  "arrow-down":
    "M11 19h2V7h-2v12zm2-2v2h2v-2h-2zm2-2v2h2v-2h-2zm0 0h2v-2h-2v2zM9 17v2h2v-2H9zm-2-2v2h2v-2H7zm0 0H5v-2h2v2z",
  check:
    "M18 5h2v2h-2V5zm-2 4V7h2v2h-2zm-2 2V9h2v2h-2zm-2 2h2v-2h-2v2zm-2 2h2v-2h-2v2zm-2 0v2h2v-2H8zm-2-2h2v2H6v-2zm0 0H4v-2h2v2z",
  warning:
    "M11 4h2v2h-2V4zM9 8V6h2v2H9zm0 8H7v-8h2v8zm2 2H9v-2h2v2zm2 0v2h-2v-2h2zm2-2h-2v2h2v-2zm0-8v8h2V8h-2zm0 0V6h-2v2h2zm-2 4h-2v4h2v-4zm0-2v2h-2v-2h2z",
  info: "M11 4h2v2h-2V4zm0 4h2v10h-2V8zm4 14v-2H9v2h6z",
  edit: "M17 4h2v2h-2V4zm-2 4V6h2v2h-2zm-2 2V8h2v2h-2zm-2 2v-2h2v2h-2zm-2 2v-2h2v2h-2zm-2 2v-2h2v2H7zm-2 2v-2h2v2H5zm0 0v2H3v-2h2zm14-8h2v10h-6v-2h4v-8zM7 16H5v-6h2v6z",
  trash:
    "M16 2v4h6v2h-2v14H4V8H2V6h6V2h8zm-2 2h-4v2h4V4zm0 4H6v12h12V8h-4zm-5 2h2v8H9v-8zm6 0h-2v8h2v-8z",
  save: "M4 4h12l4 4v12H4V4zm2 2v14h12V9h-4V6H6zm10 0v2h2l-2-2zM8 12h8v6H8v-6zm2 2v2h4v-2h-4z",
  search:
    "M6 2h8v2H6V2zM4 6V4h2v2H4zm0 8H2V6h2v8zm2 2H4v-2h2v2zm8 0v2H6v-2h8zm2-2h-2v2h2v2h2v2h2v2h2v-2h-2v-2h-2v-2h-2v-2zm0-8h2v8h-2V6zm0 0V4h-2v2h2z",
  settings:
    "M13 3h-2v2H9v2H7v2H5v2H3v2h2v2h2v2h2v2h2v2h2v-2h2v-2h2v-2h2v-2h2v-2h-2V9h-2V7h-2V5h-2V3zm0 6v6h-2V9h2z",
  home: "M14 2h-4v2H8v2H6v2H4v2H2v2h2v10h7v-6h2v6h7V12h2v-2h-2V8h-2V6h-2V4h-2V2zm0 2v2h2v2h2v2h2v2h-2v8h-3v-6H9v6H6v-8H4v-2h2V8h2V6h2V4h4z",
  plus: "M11 5v6H5v2h6v6h2v-6h6v-2h-6V5h-2z",
  minus: "M5 11v2h14v-2H5z",
  "chevron-right": "M10 7v2h2v2h2v2h-2v2h-2v2h2v-2h2v-2h2v-2h-2V9h-2V7h-2z",
  "chevron-left": "M14 7v2h-2v2H10v2h2v2h2v2h-2v-2h-2v-2H8v-2h2V9h2V7h2z",
  "chevron-up": "M7 14h2v-2h2v-2h2v2h2v2h2v-2h-2v-2h-2v-2h-2v2H9v2H7v2z",
  "chevron-down": "M7 10h2v2h2v2h2v-2h2v-2h2v2h-2v2h-2v2h-2v-2H9v-2H7v-2z",
  "more-vertical": "M10 4h4v4h-4V4zm0 6h4v4h-4v-4zm0 6h4v4h-4v-4z",
  "more-horizontal": "M4 10h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z",
  user: "M9 4h6v2H9V4zM7 8V6h2v2H7zm0 6H5V8h2v6zm2 2H7v-2h2v2zm6 0H9v2H7v2h10v-2h-2v-2zm0 0v-2h2v2h-2zm2-8v6h2V8h-2zm0 0V6h-2v2h2z",
  users:
    "M4 4h6v2H4V4zm8 0h6v2h-6V4zM2 8h2v4H2V8zm8 0h2v2h-2V8zm6 0h2v4h-2V8zm6 0h2v4h-2V8zM4 14h2v2H4v-2zm4 2v-2h2v2H8zm4 0v-2h2v2h-2zm4 0v-2h2v2h-2zm4 0v-2h2v2h-2zm-16 2h10v2H4v-2zm12 0h6v2h-6v-2z",
  clock:
    "M11 2h2v2h-2V2zM8 4V2H6v2h2zm8 0h2V2h-2v2zM4 6h2v2H4V6zm14 0h2v2h-2V6zM2 8h2v8H2V8zm18 0h2v8h-2V8zM4 18h2v-2H4v2zm14-2v2h2v-2h-2zM6 22v-2h2v2H6zm10-2v2h-2v-2h2zm-4-2v2h-2v-2h2zm-1-7v5h3v-2h-1V11h-2z",
  copy: "M4 2h11v2H6v13H4V2zm4 4h12v16H8V6zm2 2v12h8V8h-8z",
  "external-link":
    "M11 3H3v18h18v-8h-2v6H5V5h6V3zm10 0h-6v2h3v1h-1v1h-1v1h-1v1h-1v1h-1v1h2v-1h1v-1h1v-1h1V7h1V6h1V3z",
  link: "M5 7h4v2H5v6h4v2H3V7h2zm14 0h-4v2h4v6h-4v2h6V7h-2zm-9 4v2h4v-2h-4z",
  eye: "M8 6h8v2H8V6zM6 8h2v2H6V8zm12 0h-2v2h2V8zM4 10h2v4H4v-4zm14 0h2v4h-2v-4zM6 14h2v2H6v-2zm12 0h-2v2h2v-2zM8 16h8v2H8v-2zm2-6h4v4h-4v-4z",
  "eye-closed":
    "M8 6h8v2h2v1h-2v1h-2v2h-2v2H8v-2H6v-2H4V9h2V8h2V6zm0 4H6v2h2v-2zm8 2v-2h2v2h-2zm-2 0v2h-4v-2h4zm-4 4v2H8v-2h2zm4 0h-4v2H8v2H6v2h2v-2h2v-2h4v2h2v2h2v-2h-2v-2h-2v-2z",
  heart:
    "M9 2H5v2H3v4h2v2h2v2h2v2h2v2h2v-2h2v-2h2v-2h2V8h2V4h-2V2h-4v2h-2v2h-2V4H9V2zM7 4h2v2h2v2h2V6h2V4h2v2h2v2h-2v2h-2v2h-2v2h-2v-2H7v-2H5V6h2V4z",
  star: "M12 2h2v4h4v2h-2v2h-2v2h4v2h-4v6h-2v-4h-2v4H8v-6H4v-2h4V8H6V6H4V4h4v4h2v4h2V8h2V2z",
  "bell-on":
    "M12 2h2v2h-2V2zM8 4h4v2H8V4zm10 2h-4V4h4v2zM6 8h2V6H6v2zm12 0v6h2v2H4v-2h2V8h12zM6 8V6h2v2H6zm12 0h-2V6h2v2zm-4 10v2h-4v-2h4z",
  "bell-off":
    "M4 2h2v2H4V2zm4 4H6V4h2v2zm2 2H8V6h2v2zm2 2h-2V8h2v2zm2 2h-2v-2h2v2zm2 2h-2v-2h2v2zm0 0v2h2v-2h-2zm-8 4h4v2h-4v-2zM12 2h2v2h-2V2zm6 4h-4V4h4v2zm2 8h-2V8h-2V6h2v2h2v6zM4 14v-4h2V8h2v6H6v2H4v-2z",
  pin: "M12 2v4h2V4h4v4h-2v2h4v2h-5v3l2 2v2H7v-2l2-2v-3H4v-2h4V8H6V4h4v2h2V2zm-2 8V6H8v4h2zm6-4v4h-2V6h2z",
  lock: "M10 3h4v2h2v4h2v12H6V9h2V5h2V3zm4 6V5h-4v4h4zm-6 2v8h8v-8H8zm2 2h4v4h-4v-4z",
  unlock: "M10 3h4v2h2v4h-2V5h-4v4H8V5h2V3zM6 9h12v12H6V9zm2 2v8h8v-8H8zm2 2h4v4h-4v-4z",
  zap: "M9 2h8v2h-2v2h-2v2h4v2h-4v2h-2v2h-2v2h2v-2h2v-2h2v-2h4v-2h-2V8h-2V6h-2V4h-2V2zM7 8V6h2v2H7zm0 2H5V8h2v2zm0 2v-2h2v2H7zm0 2H5v-2h2v2zm0 2v-2h2v2H7zm0 0v2H5v-2h2z",
  refresh: "M19 4h-4v2h4v4h2V4h-2zM3 18V8h2v6h6v2H5v2h14v-2h-3v-2h5v6H3zm12-6V8H5V6h12v6h-2z",
  download: "M13 3h-2v8H8v-2H6v2h2v2h2v2h4v-2h2v-2h2v-2h-2v2h-3V3zM6 18v-2H4v4h16v-4h-2v2H6z",
  upload:
    "M13 19h-2v-8H8v2H6v-2h2v-2h2V7h4v2h2v2h2v2h-2v-2h-3v8zM6 6V4H4v4h2V6zm14 0h-2v2h2V4h-2v2zm-4 14v-2H8v2H6v2h12v-2h-2z",
  play: "M6 4h2v2h2v2h2v2h2v2h-2v2h-2v2H8v2H6V4z",
  pause: "M6 4h4v16H6V4zm8 0h4v16h-4V4z",
  stop: "M6 6h12v12H6V6z",
  // Outcome icons
  "star-filled": "M12 2l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6l2-6z",
  "half-circle": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10V2z",
  skull:
    "M8 2h8v2h2v4h-2v2h-2v2h-4v-2H8V8H6V4h2V2zm2 4v2h4V6h-4zm-2 8h2v2H8v-2zm6 0h2v2h-2v-2zM6 16h12v2H6v-2zm2 4h8v2H8v-2z",
  // Control mode icons
  sparkles:
    "M9 2h2v2h2v2h-2v2H9V6H7V4h2V2zm8 6h2v2h2v2h-2v2h-2v-2h-2v-2h2V8zM5 12h2v2h2v2H7v2H5v-2H3v-2h2v-2z",
  robot:
    "M9 2h6v2H9V2zM7 6h2V4h6v2h2v2h2v8h-2v2H9v-2H7v-2H5V8h2V6zm2 4h2v2H9v-2zm4 0h2v2h-2v-2zm-4 6h6v-2H9v2z",
  // Ability icons
  muscle:
    "M6 4h2v2h2v2h2V6h2V4h2v2h2v2h-2v2h-2v2h2v2h2v2h-2v2h-2v-2h-2v-2h-2v2H8v2H6v-2h2v-2h2v-2H8v-2H6V8h2V6H6V4z",
  brain:
    "M10 2h4v2h2v2h2v4h-2v2h2v4h-2v2h-2v2h-4v-2H8v-2H6v-4h2v-2H6V6h2V4h2V2zm0 4v2h4V6h-4zm-2 4h2v4h4v-4h2v4h-2v2h-4v-2H8v-4z",
  flame: "M10 2h4v2h2v2h-2v2h2v2h-2v2h-2v2h2v2h2v2h-2v2H8v-2H6v-2H4v-4h2v-2h2V8H6V6h2V4h2V2z",
  lightning: "M11 2h4v2h-2v2h-2v2h4v2h-2v2h-2v2h-2v2h-2v2h2v-2h2v-2h2v-2h2v-2h-4V8h2V6h2V4h-4V2z",
  // Session icons
  clipboard: "M8 2h8v2h2v2h-2v14H8V6H6V4h2V2zm2 2v2h4V4h-4zm0 6h4v2h-4v-2zm0 4h4v2h-4v-2z",
  database:
    "M6 4h12v2H6V4zm0 4h2v2H6V8zm12 0h-2v2h2V8zM4 8h2v8H4V8zm14 0h2v8h-2V8zm-2 8H8v2h8v-2zm-12 0h2v2H4v-2zm14 0h2v2h-2v-2z",
} as const;

// Create icon definitions
const uiIconDefinitions: Record<string, IconDefinition> = {
  // Navigation
  "ui-close": {
    name: "close",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.close),
    emoji: "✕",
  },
  "ui-menu": {
    name: "menu",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.menu),
    emoji: "☰",
  },
  "ui-arrow-right": {
    name: "arrow-right",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["arrow-right"]),
    emoji: "→",
  },
  "ui-arrow-left": {
    name: "arrow-left",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["arrow-left"]),
    emoji: "←",
  },
  "ui-arrow-up": {
    name: "arrow-up",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["arrow-up"]),
    emoji: "↑",
  },
  "ui-arrow-down": {
    name: "arrow-down",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["arrow-down"]),
    emoji: "↓",
  },
  "ui-chevron-right": {
    name: "chevron-right",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["chevron-right"]),
    emoji: "›",
  },
  "ui-chevron-left": {
    name: "chevron-left",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["chevron-left"]),
    emoji: "‹",
  },
  "ui-chevron-up": {
    name: "chevron-up",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["chevron-up"]),
    emoji: "^",
  },
  "ui-chevron-down": {
    name: "chevron-down",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["chevron-down"]),
    emoji: "v",
  },

  // Actions
  "ui-check": {
    name: "check",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.check),
    emoji: "✓",
  },
  "ui-plus": {
    name: "plus",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.plus),
    emoji: "+",
  },
  "ui-minus": {
    name: "minus",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.minus),
    emoji: "-",
  },
  "ui-edit": {
    name: "edit",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.edit),
    emoji: "✏️",
  },
  "ui-trash": {
    name: "trash",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.trash),
    emoji: "🗑️",
  },
  "ui-save": {
    name: "save",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.save),
    emoji: "💾",
  },
  "ui-copy": {
    name: "copy",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.copy),
    emoji: "📋",
  },
  "ui-search": {
    name: "search",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.search),
    emoji: "🔍",
  },
  "ui-settings": {
    name: "settings",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.settings),
    emoji: "⚙️",
  },
  "ui-refresh": {
    name: "refresh",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.refresh),
    emoji: "🔄",
  },
  "ui-download": {
    name: "download",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.download),
    emoji: "⬇️",
  },
  "ui-upload": {
    name: "upload",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.upload),
    emoji: "⬆️",
  },

  // Status
  "ui-warning": {
    name: "warning",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.warning),
    emoji: "⚠️",
  },
  "ui-info": {
    name: "info",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.info),
    emoji: "ℹ️",
  },

  // Common UI
  "ui-home": {
    name: "home",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.home),
    emoji: "🏠",
  },
  "ui-user": {
    name: "user",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.user),
    emoji: "👤",
  },
  "ui-users": {
    name: "users",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.users),
    emoji: "👥",
  },
  "ui-clock": {
    name: "clock",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.clock),
    emoji: "🕐",
  },
  "ui-link": {
    name: "link",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.link),
    emoji: "🔗",
  },
  "ui-external-link": {
    name: "external-link",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["external-link"]),
    emoji: "↗️",
  },
  "ui-eye": {
    name: "eye",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.eye),
    emoji: "👁️",
  },
  "ui-eye-closed": {
    name: "eye-closed",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["eye-closed"]),
    emoji: "👁️‍🗨️",
  },
  "ui-heart": {
    name: "heart",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.heart),
    emoji: "❤️",
  },
  "ui-star": {
    name: "star",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.star),
    emoji: "⭐",
  },
  "ui-bell-on": {
    name: "bell-on",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["bell-on"]),
    emoji: "🔔",
  },
  "ui-bell-off": {
    name: "bell-off",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["bell-off"]),
    emoji: "🔕",
  },
  "ui-pin": {
    name: "pin",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.pin),
    emoji: "📌",
  },
  "ui-lock": {
    name: "lock",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.lock),
    emoji: "🔒",
  },
  "ui-unlock": {
    name: "unlock",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.unlock),
    emoji: "🔓",
  },
  "ui-zap": {
    name: "zap",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.zap),
    emoji: "⚡",
  },

  // More options
  "ui-more-vertical": {
    name: "more-vertical",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["more-vertical"]),
    emoji: "⋮",
  },
  "ui-more-horizontal": {
    name: "more-horizontal",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["more-horizontal"]),
    emoji: "⋯",
  },

  // Media controls
  "ui-play": {
    name: "play",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.play),
    emoji: "▶️",
  },
  "ui-pause": {
    name: "pause",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.pause),
    emoji: "⏸️",
  },
  "ui-stop": {
    name: "stop",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.stop),
    emoji: "⏹️",
  },

  // Outcome icons
  "ui-outcome-critical-success": {
    name: "outcome-critical-success",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["star-filled"]),
    emoji: "★",
  },
  "ui-outcome-success": {
    name: "outcome-success",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.check),
    emoji: "✓",
  },
  "ui-outcome-partial": {
    name: "outcome-partial",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS["half-circle"]),
    emoji: "◐",
  },
  "ui-outcome-failure": {
    name: "outcome-failure",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.close),
    emoji: "✗",
  },
  "ui-outcome-critical-failure": {
    name: "outcome-critical-failure",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.skull),
    emoji: "☠",
  },

  // Control mode icons
  "ui-control-manual": {
    name: "control-manual",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.user),
    emoji: "👤",
  },
  "ui-control-assist": {
    name: "control-assist",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.sparkles),
    emoji: "✨",
  },
  "ui-control-auto": {
    name: "control-auto",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.robot),
    emoji: "🤖",
  },

  // Ability icons
  "ui-ability-body": {
    name: "ability-body",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.muscle),
    emoji: "💪",
  },
  "ui-ability-mind": {
    name: "ability-mind",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.brain),
    emoji: "🧠",
  },
  "ui-ability-resolve": {
    name: "ability-resolve",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.flame),
    emoji: "🔥",
  },
  "ui-ability-reflexes": {
    name: "ability-reflexes",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.lightning),
    emoji: "⚡",
  },

  // Session/data icons
  "ui-clipboard": {
    name: "clipboard",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.clipboard),
    emoji: "📋",
  },
  "ui-database": {
    name: "database",
    category: "ui",
    svg: createSvgIcon(ICON_PATHS.database),
    emoji: "💾",
  },
};

// Export for direct access. Registration happens lazily inside the
// registry (see ensureDefaultIcons in icon-registry.ts) so this module
// stays side-effect-free and safe to tree-shake.
export { uiIconDefinitions };
