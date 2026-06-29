import type { ColorScale } from "./theme-config.js";

/**
 * Generate a full color scale from a base color (500)
 * This creates lighter (50-400) and darker (600-950) variants
 */
export function generateColorScale(base500: string): ColorScale {
  return {
    500: base500,
  };
}

/**
 * Fantasy genre colors - royal purples and golds
 */
export const fantasyColors = {
  primary: {
    50: "#f5f3f7",
    100: "#e8e4ed",
    200: "#d4cce0",
    300: "#b8a9c8",
    400: "#a795b9",
    500: "#9686ab",
    600: "#7a6a8f",
    700: "#645574",
    800: "#534661",
    900: "#453b50",
    950: "#2a2430",
  } satisfies ColorScale,
  accent: {
    50: "#fdf9eb",
    100: "#f9efc8",
    200: "#f3dc8e",
    300: "#ecc650",
    400: "#e4b02b",
    500: "#d4a72c",
    600: "#b37f1a",
    700: "#8f5c18",
    800: "#774a1b",
    900: "#653e1c",
    950: "#3a200c",
  } satisfies ColorScale,
  secondary: {
    500: "#8b6914",
  } satisfies ColorScale,
  success: {
    500: "#2d7a30",
  } satisfies ColorScale,
  error: {
    500: "#c73030",
  } satisfies ColorScale,
  warning: {
    500: "#d68a1c",
  } satisfies ColorScale,
  info: {
    500: "#3a6ca0",
  } satisfies ColorScale,
};

/**
 * Sci-Fi genre colors - cyans, magentas, neon greens
 */
export const scifiColors = {
  primary: {
    50: "#e6faff",
    100: "#b3f0ff",
    200: "#80e6ff",
    300: "#4dddff",
    400: "#26d6ff",
    500: "#00d4ff",
    600: "#00aacc",
    700: "#008099",
    800: "#005566",
    900: "#002b33",
    950: "#001a1f",
  } satisfies ColorScale,
  accent: {
    50: "#ffe6ff",
    100: "#ffb3ff",
    200: "#ff80ff",
    300: "#ff4dff",
    400: "#ff26ff",
    500: "#ff00ff",
    600: "#cc00cc",
    700: "#990099",
    800: "#660066",
    900: "#330033",
    950: "#1a001a",
  } satisfies ColorScale,
  secondary: {
    500: "#00ff66",
  } satisfies ColorScale,
  success: {
    500: "#00ff66",
  } satisfies ColorScale,
  error: {
    500: "#ff3366",
  } satisfies ColorScale,
  warning: {
    500: "#ffff00",
  } satisfies ColorScale,
  info: {
    500: "#00aaff",
  } satisfies ColorScale,
};

/**
 * Paranoia genre colors - reds, yellows, clinical whites
 */
export const paranoiaColors = {
  primary: {
    50: "#fee2e2",
    100: "#fecaca",
    200: "#fca5a5",
    300: "#f87171",
    400: "#ef4444",
    500: "#cc0000",
    600: "#a30000",
    700: "#7a0000",
    800: "#520000",
    900: "#290000",
    950: "#140000",
  } satisfies ColorScale,
  accent: {
    50: "#fefce8",
    100: "#fef9c3",
    200: "#fef08a",
    300: "#fde047",
    400: "#fcd34d",
    500: "#ffcc00",
    600: "#ca9800",
    700: "#a16207",
    800: "#854d0e",
    900: "#713f12",
    950: "#422006",
  } satisfies ColorScale,
  secondary: {
    500: "#ffffff",
  } satisfies ColorScale,
  success: {
    500: "#00cc00",
  } satisfies ColorScale,
  error: {
    500: "#cc0000",
  } satisfies ColorScale,
  warning: {
    500: "#ff6600",
  } satisfies ColorScale,
  info: {
    500: "#0066cc",
  } satisfies ColorScale,
};

/**
 * Horror genre colors - crimsons, sickly greens
 */
export const horrorColors = {
  primary: {
    50: "#fce8ec",
    100: "#f8c7d0",
    200: "#f0909f",
    300: "#e45a73",
    400: "#b94056",
    500: "#8b2942",
    600: "#702135",
    700: "#561929",
    800: "#3d121d",
    900: "#240b11",
    950: "#120508",
  } satisfies ColorScale,
  accent: {
    50: "#ecfce8",
    100: "#d0f8c7",
    200: "#9ff090",
    300: "#73e45a",
    400: "#56b940",
    500: "#4a8b2a",
    600: "#3b7022",
    700: "#2c561a",
    800: "#1e3d12",
    900: "#10240a",
    950: "#081205",
  } satisfies ColorScale,
  secondary: {
    500: "#3d2944",
  } satisfies ColorScale,
  success: {
    500: "#4a8b2a",
  } satisfies ColorScale,
  error: {
    500: "#8b2942",
  } satisfies ColorScale,
  warning: {
    500: "#b5a020",
  } satisfies ColorScale,
  info: {
    500: "#446680",
  } satisfies ColorScale,
};

/**
 * Dungeon crawl genre colors - stone grays, torchlight oranges
 */
export const dungeonColors = {
  primary: {
    50: "#f2f2f5",
    100: "#e5e5eb",
    200: "#ccccd6",
    300: "#a8a8b8",
    400: "#7a7a8c",
    500: "#4a4a58",
    600: "#3b3b46",
    700: "#2c2c35",
    800: "#1e1e24",
    900: "#101013",
    950: "#08080a",
  } satisfies ColorScale,
  accent: {
    50: "#fef3e8",
    100: "#fde4c8",
    200: "#fbc88e",
    300: "#f7a654",
    400: "#f28a2a",
    500: "#e07020",
    600: "#b35a19",
    700: "#864313",
    800: "#5a2d0d",
    900: "#2d1607",
    950: "#170b03",
  } satisfies ColorScale,
  secondary: {
    500: "#6a5a4a",
  } satisfies ColorScale,
  success: {
    500: "#40804a",
  } satisfies ColorScale,
  error: {
    500: "#a03030",
  } satisfies ColorScale,
  warning: {
    500: "#c97a20",
  } satisfies ColorScale,
  info: {
    500: "#5a7a8a",
  } satisfies ColorScale,
};

/**
 * Paranoia clearance level corolloraries — see `paranoiaColors` for the
 * main genre palette; this set is the clearance ladder used by
 * `<ClearancePanel>` etc.
 */
export const clearanceLevelColors = {
  infrared: "#1a1a1a",
  red: "#cc0000",
  orange: "#ff6600",
  yellow: "#ffcc00",
  green: "#00cc00",
  blue: "#0066cc",
  indigo: "#4b0082",
  violet: "#8b00ff",
  ultraviolet: "#ffffff",
};

/**
 * Cassette-retro — PHOSPHOR (green P1 monochrome terminal).
 * Forked from the sci-fi palette, dragged from cyan/magenta toward phosphor green.
 * One emission hue at many luminances; amber + alarm red are the only off-hue colours.
 */
export const cassetteColors = {
  primary: {
    50: "#e9ffef",
    100: "#c4ffd6",
    200: "#93ffb5",
    300: "#5cff8c",
    400: "#45ff79",
    500: "#33ff66",
    600: "#1fcc4e",
    700: "#18a03e",
    800: "#137a30",
    900: "#0d5220",
    950: "#073312",
  } satisfies ColorScale,
  accent: {
    50: "#f6ffe6",
    100: "#e8ffbe",
    200: "#d6ff8c",
    300: "#c2ff5c",
    400: "#b8ff44",
    500: "#aaff33",
    600: "#88d61f",
    700: "#69a818",
    800: "#4f7d14",
    900: "#38560f",
    950: "#1f3307",
  } satisfies ColorScale,
  secondary: {
    500: "#39ff7a",
  } satisfies ColorScale,
  success: {
    500: "#33ff66",
  } satisfies ColorScale,
  error: {
    500: "#ff2a24",
  } satisfies ColorScale,
  warning: {
    500: "#ffb000",
  } satisfies ColorScale,
  info: {
    500: "#2bd4b0",
  } satisfies ColorScale,
};

/**
 * Cassette-retro — OXIDE (warm amber/beige analog-tape console).
 * Amber P3 screen set in aged-ABS beige hardware. Amber bright = live segments;
 * rust red = fault. Ships as the sibling `cassette-oxide` preset.
 */
export const oxideColors = {
  primary: {
    50: "#fdf0e6",
    100: "#fad6b8",
    200: "#f5b681",
    300: "#ef914a",
    400: "#e57220",
    500: "#d35600",
    600: "#a84400",
    700: "#7d3300",
    800: "#522200",
    900: "#2e1300",
    950: "#1a0b00",
  } satisfies ColorScale,
  accent: {
    50: "#fef6e6",
    100: "#fde7b8",
    200: "#fbd581",
    300: "#f8c14a",
    400: "#f5b521",
    500: "#f2a900",
    600: "#c28700",
    700: "#946600",
    800: "#664600",
    900: "#3d2a00",
    950: "#241900",
  } satisfies ColorScale,
  secondary: {
    500: "#ffd27a",
  } satisfies ColorScale,
  success: {
    500: "#46c24a",
  } satisfies ColorScale,
  error: {
    500: "#c0241b",
  } satisfies ColorScale,
  warning: {
    500: "#b8860b",
  } satisfies ColorScale,
  info: {
    500: "#fbf5e6",
  } satisfies ColorScale,
};

/**
 * Deadband-grim — retro-pulp GRIMDARK ("COSMIC DOOMED SEAS"): warm-dark earthy.
 * Weathered steel / rust / olive / bone-tan is the whole world; red + amber are
 * rationed alert spots only. The de-neon target — no glow, no saturation soup.
 */
export const grimColors = {
  primary: {
    300: "#d8a070",
    400: "#d0925a",
    500: "#c8804a",
    600: "#a8682f",
    700: "#824f24",
    800: "#5a3719",
    900: "#33200f",
    950: "#1c1209",
  } satisfies ColorScale,
  accent: {
    300: "#ecc26a",
    400: "#e6b03f",
    500: "#e0a020",
    600: "#b67f15",
    700: "#8a6010",
    800: "#5e420c",
    900: "#352609",
    950: "#1d1505",
  } satisfies ColorScale,
  secondary: {
    500: "#9a8f78",
  } satisfies ColorScale,
  success: {
    500: "#5d6b3f",
  } satisfies ColorScale,
  error: {
    500: "#c0392b",
  } satisfies ColorScale,
  warning: {
    500: "#b8732e",
  } satisfies ColorScale,
  info: {
    500: "#5e7d80",
  } satisfies ColorScale,
};
