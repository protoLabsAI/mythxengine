import { addons } from "storybook/manager-api";
import { create } from "storybook/theming/create";

const glyphKitTheme = create({
  base: "dark",

  // Brand
  brandTitle: "MythxEngine | GlyphKit",
  brandUrl: "https://protolabs.studio",
  brandTarget: "_blank",

  // Colors
  colorPrimary: "#9686ab",
  colorSecondary: "#d4a72c",

  // UI
  appBg: "#0a0a0c",
  appContentBg: "#0a0a0c",
  appBorderColor: "#1a1a24",
  appBorderRadius: 0,

  // Typography
  fontBase: '"Arial", "Helvetica", sans-serif',
  fontCode: '"Press Start 2P", monospace',

  // Text colors
  textColor: "#f0f0f5",
  textInverseColor: "#0a0a0c",
  textMutedColor: "#808090",

  // Toolbar colors
  barTextColor: "#c0c0d0",
  barSelectedColor: "#d4a72c",
  barHoverColor: "#d4a72c",
  barBg: "#0a0a0c",

  // Form colors
  inputBg: "#16161e",
  inputBorder: "#1e1e28",
  inputTextColor: "#f0f0f5",
  inputBorderRadius: 0,
});

addons.setConfig({
  theme: glyphKitTheme,
  sidebar: {
    showRoots: true,
  },
});
