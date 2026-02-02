import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  PixelDialog,
  PixelAlert,
  type DialogVariantPreset,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelDialog provides modal/dialog components with animated entry and exit.
 */
const meta: Meta<typeof PixelDialog> = {
  title: "Motion/Dialogs",
  component: PixelDialog,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    variant: {
      control: { type: "select" },
      options: [
        "slideTop",
        "slideBottom",
        "slideLeft",
        "slideRight",
        "scale",
        "scaleY",
        "fade",
      ],
      description: "Animation variant preset",
    },
    showOverlay: {
      control: "boolean",
      description: "Show backdrop overlay",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelDialog>;

const dialogStyle: React.CSSProperties = {
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  width: "320px",
  padding: "24px",
  backgroundColor: "var(--surface)",
  border: "4px solid var(--foreground)",
  fontFamily: "var(--font-pixel)",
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
 * Interactive dialog demo with variant selection
 */
export const Interactive: Story = {
  render: (args) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
      <div style={{ padding: "48px" }}>
        <button type="button" onClick={() => setIsOpen(true)} style={buttonStyle}>
          OPEN DIALOG
        </button>

        <PixelDialog
          open={isOpen}
          onClose={() => setIsOpen(false)}
          variant={args.variant}
          showOverlay={args.showOverlay}
          style={dialogStyle}
        >
          <h2 style={{ marginBottom: "16px", fontSize: "16px" }}>DIALOG TITLE</h2>
          <p style={{ marginBottom: "24px", fontSize: "12px", lineHeight: "1.5" }}>
            This is a pixel-perfect animated dialog with {args.variant} animation.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{ ...buttonStyle, backgroundColor: "var(--surface)" }}
            >
              CANCEL
            </button>
            <button type="button" onClick={() => setIsOpen(false)} style={buttonStyle}>
              CONFIRM
            </button>
          </div>
        </PixelDialog>
      </div>
    );
  },
  args: {
    variant: "scale",
    showOverlay: true,
  },
};

/**
 * All dialog variants comparison
 */
export const AllVariants: Story = {
  render: () => {
    const [openDialog, setOpenDialog] = useState<string | null>(null);

    const variants: DialogVariantPreset[] = [
      "slideTop",
      "slideBottom",
      "slideLeft",
      "slideRight",
      "scale",
      "scaleY",
      "fade",
    ];

    return (
      <div style={{ padding: "48px" }}>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          {variants.map((variant) => (
            <button
              type="button"
              key={variant}
              onClick={() => setOpenDialog(variant)}
              style={{ ...buttonStyle, fontSize: "10px" }}
            >
              {variant.toUpperCase()}
            </button>
          ))}
        </div>

        {variants.map((variant) => (
          <PixelDialog
            key={variant}
            open={openDialog === variant}
            onClose={() => setOpenDialog(null)}
            variant={variant}
            style={dialogStyle}
          >
            <h2 style={{ marginBottom: "16px", fontSize: "14px" }}>
              {variant.toUpperCase()}
            </h2>
            <p style={{ marginBottom: "24px", fontSize: "11px" }}>
              This dialog uses the "{variant}" animation variant.
            </p>
            <button type="button" onClick={() => setOpenDialog(null)} style={buttonStyle}>
              CLOSE
            </button>
          </PixelDialog>
        ))}
      </div>
    );
  },
};

/**
 * Game-style confirmation dialog
 */
export const GameConfirmation: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);

    return (
      <div style={{ padding: "48px" }}>
        <button type="button" onClick={() => setIsOpen(true)} style={buttonStyle}>
          QUIT GAME
        </button>

        <PixelDialog
          open={isOpen}
          onClose={() => setIsOpen(false)}
          variant="scale"
          style={{
            ...dialogStyle,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "32px", marginBottom: "16px" }}>⚠️</div>
          <h2 style={{ marginBottom: "12px", fontSize: "14px" }}>QUIT GAME?</h2>
          <p
            style={{
              marginBottom: "24px",
              fontSize: "10px",
              color: "var(--foreground-muted)",
            }}
          >
            All unsaved progress will be lost!
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{ ...buttonStyle, backgroundColor: "var(--error)" }}
            >
              QUIT
            </button>
            <button type="button" onClick={() => setIsOpen(false)} style={buttonStyle}>
              CANCEL
            </button>
          </div>
        </PixelDialog>
      </div>
    );
  },
};

/**
 * Alert notification popup
 */
export const AlertNotification: Story = {
  render: () => {
    const [showAlert, setShowAlert] = useState(false);

    return (
      <div style={{ padding: "48px" }}>
        <button type="button" onClick={() => setShowAlert(true)} style={buttonStyle}>
          SHOW ALERT
        </button>

        <PixelAlert
          open={showAlert}
          onClose={() => setShowAlert(false)}
          position="top"
          style={{
            padding: "16px 24px",
            backgroundColor: "var(--success)",
            border: "4px solid var(--foreground)",
            fontFamily: "var(--font-pixel)",
            fontSize: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "20px" }}>✓</span>
            <span>ITEM EQUIPPED SUCCESSFULLY!</span>
            <button
              type="button"
              onClick={() => setShowAlert(false)}
              style={{
                background: "none",
                border: "none",
                fontSize: "16px",
                cursor: "pointer",
                marginLeft: "auto",
              }}
            >
              ✕
            </button>
          </div>
        </PixelAlert>

        {showAlert && (
          <div
            style={{
              marginTop: "24px",
              fontSize: "12px",
              color: "var(--foreground-muted)",
            }}
          >
            Alert can be dismissed with the X button
          </div>
        )}
      </div>
    );
  },
};

/**
 * Shop interface with slide drawer
 */
export const ShopDrawer: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(false);

    const items = [
      { name: "POTION", price: 50, emoji: "🧪" },
      { name: "ANTIDOTE", price: 30, emoji: "💊" },
      { name: "TENT", price: 100, emoji: "⛺" },
      { name: "ROPE", price: 25, emoji: "🪢" },
    ];

    return (
      <div style={{ padding: "48px", minHeight: "400px" }}>
        <button type="button" onClick={() => setIsOpen(true)} style={buttonStyle}>
          OPEN SHOP
        </button>

        <PixelDialog
          open={isOpen}
          onClose={() => setIsOpen(false)}
          variant="slideRight"
          style={{
            top: 0,
            right: 0,
            bottom: 0,
            left: "auto",
            transform: "none",
            width: "280px",
            padding: "0",
            backgroundColor: "var(--surface)",
            border: "none",
            borderLeft: "4px solid var(--foreground)",
            fontFamily: "var(--font-pixel)",
          }}
        >
          <div
            style={{
              padding: "16px",
              borderBottom: "4px solid var(--foreground)",
              fontSize: "14px",
            }}
          >
            🏪 ITEM SHOP
          </div>

          <div style={{ padding: "16px" }}>
            {items.map((item, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "12px",
                  marginBottom: "8px",
                  border: "2px solid var(--foreground-muted)",
                  cursor: "pointer",
                }}
              >
                <span style={{ fontSize: "20px", marginRight: "12px" }}>
                  {item.emoji}
                </span>
                <span style={{ flex: 1, fontSize: "11px" }}>{item.name}</span>
                <span style={{ fontSize: "10px", color: "var(--warning)" }}>
                  {item.price}G
                </span>
              </div>
            ))}
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              padding: "16px",
              borderTop: "4px solid var(--foreground)",
              backgroundColor: "var(--surface)",
            }}
          >
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{ ...buttonStyle, width: "100%" }}
            >
              CLOSE SHOP
            </button>
          </div>
        </PixelDialog>
      </div>
    );
  },
};
