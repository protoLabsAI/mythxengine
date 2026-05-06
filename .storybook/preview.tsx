import type { Preview, Decorator } from "@storybook/react";
import { withTheme } from "./withTheme";

// Storybook Tailwind entry: @import "tailwindcss" + all @source directives
// must live in one file so the scanner is fully configured before it starts.
// globals.css is imported by storybook.css for CSS variables and custom classes.
import "./tailwind-storybook.css";
import "../stories/storybook.css";

const preview: Preview = {
  decorators: [withTheme as Decorator],
  globalTypes: {
    theme: {
      name: "Theme",
      description: "Select TTRPG genre theme",
      toolbar: {
        icon: "paintbrush",
        items: [
          { value: "kingdom-quest", title: "\u2694\uFE0F Kingdom Quest (Fantasy)" },
          { value: "neon-terminal", title: "\uD83E\uDD16 Neon Terminal (Sci-Fi)" },
          { value: "alpha-complex", title: "\uD83D\uDC41\uFE0F Alpha Complex (Paranoia)" },
          { value: "shadow-realm", title: "\uD83D\uDC80 Shadow Realm (Horror)" },
          { value: "deep-dungeon", title: "\uD83C\uDFF0 Deep Dungeon (Crawl)" },
        ],
        dynamicTitle: true,
      },
    },
    colorScheme: {
      name: "Color Scheme",
      description: "Light or dark mode",
      toolbar: {
        icon: "circlehollow",
        items: [
          { value: "dark", title: "\uD83C\uDF11 Dark (Default)" },
          { value: "light", title: "\u2600\uFE0F Light (Hidden)" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: "kingdom-quest",
    colorScheme: "dark",
  },
  parameters: {
    viewport: {
      viewports: {
        retro4x3: {
          name: "Retro 4:3 (1024x768)",
          styles: {
            width: "1024px",
            height: "768px",
          },
        },
        retro4x3Small: {
          name: "Retro 4:3 Small (800x600)",
          styles: {
            width: "800px",
            height: "600px",
          },
        },
        standard: {
          name: "Standard (1280x720)",
          styles: {
            width: "1280px",
            height: "720px",
          },
        },
        widescreen: {
          name: "Widescreen (1920x1080)",
          styles: {
            width: "1920px",
            height: "1080px",
          },
        },
      },
      defaultViewport: "retro4x3",
    },
    backgrounds: {
      disable: true, // Use theme backgrounds instead
    },
    layout: "centered",
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: {
      theme: {
        base: "dark",
        // Match theme colors
        colorPrimary: "#9686ab",
        colorSecondary: "#d4a72c",
        // UI
        appBg: "#0a0a0c",
        appContentBg: "#12121a",
        appBorderColor: "#1a1a24",
        appBorderRadius: 0,
        // Typography
        fontBase: "Arial, Helvetica, sans-serif",
        fontCode: '"Press Start 2P", monospace',
        // Text colors
        textColor: "#f0f0f5",
        textInverseColor: "#0a0a0c",
        textMutedColor: "#808090",
        // Toolbar colors
        barTextColor: "#c0c0d0",
        barSelectedColor: "#d4a72c",
        barBg: "#0a0a0c",
        // Form colors
        inputBg: "#16161e",
        inputBorder: "#1e1e28",
        inputTextColor: "#f0f0f5",
        inputBorderRadius: 0,
      },
    },
  },
};

export default preview;
