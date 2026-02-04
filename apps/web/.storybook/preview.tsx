import type { Preview } from "@storybook/react";
import React from "react";
import "../src/app/globals.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: "dark",
      values: [
        {
          name: "dark",
          value: "#0a0a0c",
        },
        {
          name: "surface",
          value: "#1a1a1e",
        },
        {
          name: "light",
          value: "#f0f0f5",
        },
      ],
    },
    nextjs: {
      appDirectory: true,
    },
  },
  decorators: [
    (Story) => (
      <div
        className="font-body"
        style={{
          // Apply fantasy theme CSS variables for stories
          "--background": "#0a0a0c",
          "--foreground": "#e8e8f0",
          "--foreground-secondary": "#b0b0c0",
          "--foreground-muted": "#808090",
          "--surface": "#1a1a1e",
          "--surface-elevated": "#2a2a2e",
          "--primary": "#d4a72c",
          "--primary-foreground": "#0a0a0c",
          "--accent": "#9686ab",
          "--accent-foreground": "#e8e8f0",
          "--success": "#4ade80",
          "--warning": "#facc15",
          "--error": "#ef4444",
        } as React.CSSProperties}
      >
        <Story />
      </div>
    ),
  ],
};

export default preview;
