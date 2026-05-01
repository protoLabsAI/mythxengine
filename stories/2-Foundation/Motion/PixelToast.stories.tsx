import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PixelToast } from "@mythxengine/mythx-theme";

/**
 * PixelToast is a fixed-position toast notification matching the GlyphKit 16-bit aesthetic.
 *
 * - Pixel borders (no border-radius)
 * - Theme CSS variables (--primary, --foreground, --background, --destructive)
 * - Pixel font (font-pixel)
 * - Step-based pixel animation for entrance/exit
 * - PixelButton action buttons
 * - Optional countdown display
 * - Optional error state with destructive colors
 */
const meta: Meta<typeof PixelToast> = {
  title: "2 Foundation/Motion/PixelToast",
  component: PixelToast,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    open: { control: "boolean" },
    title: { control: "text" },
    message: { control: "text" },
    countdown: { control: { type: "number", min: 0, max: 30 } },
    loading: { control: "boolean" },
    error: { control: "text" },
    actionLabel: { control: "text" },
    dismissLabel: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof PixelToast>;

const storyContainerStyle: React.CSSProperties = {
  padding: "48px",
  minHeight: "200px",
  position: "relative",
};

const buttonStyle: React.CSSProperties = {
  padding: "8px 16px",
  fontFamily: "var(--font-pixel)",
  fontSize: "12px",
  border: "4px solid var(--foreground)",
  backgroundColor: "var(--primary)",
  color: "var(--foreground)",
  cursor: "pointer",
};

/**
 * Default toast — update available with countdown
 */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={storyContainerStyle}>
        <button type="button" style={buttonStyle} onClick={() => setOpen(true)}>
          SHOW TOAST
        </button>
        <PixelToast
          open={open}
          title="Update Available"
          message="A new version is ready."
          actionLabel="UPDATE"
          onAction={() => setOpen(false)}
          dismissLabel="DISMISS"
          onDismiss={() => setOpen(false)}
        />
      </div>
    );
  },
};

/**
 * Toast with countdown timer
 */
export const WithCountdown: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [count, setCount] = useState(10);

    React.useEffect(() => {
      if (!open) return;
      if (count <= 0) {
        setOpen(false);
        return;
      }
      const timer = setTimeout(() => setCount((c) => c - 1), 1000);
      return () => clearTimeout(timer);
    }, [open, count]);

    const handleShow = () => {
      setCount(10);
      setOpen(true);
    };

    return (
      <div style={storyContainerStyle}>
        <button type="button" style={buttonStyle} onClick={handleShow}>
          SHOW COUNTDOWN TOAST
        </button>
        <PixelToast
          open={open}
          title="Update Available"
          message="A new version is ready."
          countdown={count}
          actionLabel="UPDATE NOW"
          onAction={() => setOpen(false)}
          dismissLabel="DISMISS"
          onDismiss={() => setOpen(false)}
          onMouseEnter={() => setCount(10)}
        />
      </div>
    );
  },
};

/**
 * Error state — destructive styling
 */
export const WithError: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={storyContainerStyle}>
        <button type="button" style={buttonStyle} onClick={() => setOpen(true)}>
          SHOW ERROR TOAST
        </button>
        <PixelToast
          open={open}
          title="Update Failed"
          message="Could not apply the update."
          error="Network error: failed to fetch update manifest."
          actionLabel="RETRY"
          onAction={() => setOpen(false)}
          dismissLabel="DISMISS"
          onDismiss={() => setOpen(false)}
        />
      </div>
    );
  },
};

/**
 * Loading state — action in progress
 */
export const Loading: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={storyContainerStyle}>
        <button type="button" style={buttonStyle} onClick={() => setOpen(true)}>
          SHOW LOADING TOAST
        </button>
        <PixelToast
          open={open}
          title="Updating…"
          message="Applying new version. Please wait."
          loading={true}
          actionLabel="UPDATE"
          onAction={() => {}}
          dismissLabel="DISMISS"
          onDismiss={() => setOpen(false)}
        />
      </div>
    );
  },
};

/**
 * Dismissed animation — click dismiss to see exit animation
 */
export const DismissedAnimation: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={storyContainerStyle}>
        <button type="button" style={buttonStyle} onClick={() => setOpen(true)}>
          SHOW TOAST
        </button>
        {!open && (
          <p
            style={{
              fontFamily: "var(--font-pixel)",
              fontSize: "12px",
              color: "var(--foreground)",
              opacity: 0.6,
              marginTop: "12px",
            }}
          >
            Toast dismissed. Click SHOW TOAST to replay.
          </p>
        )}
        <PixelToast
          open={open}
          title="Quest Complete!"
          message="You earned 500 XP."
          actionLabel="CLAIM"
          onAction={() => setOpen(false)}
          dismissLabel="SKIP"
          onDismiss={() => setOpen(false)}
        />
      </div>
    );
  },
};
