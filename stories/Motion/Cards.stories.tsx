import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  PixelCard,
  PixelCardFan,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelCard provides animated card components for hover, selection, and fan layouts.
 */
const meta: Meta<typeof PixelCard> = {
  title: "Motion/Cards",
  component: PixelCard,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["default", "selectable", "fan", "flip", "stack", "grid"],
      description: "Animation variant preset",
    },
    selected: {
      control: "boolean",
      description: "Selection state (for selectable variant)",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelCard>;

const cardStyle: React.CSSProperties = {
  width: "120px",
  height: "160px",
  padding: "12px",
  backgroundColor: "var(--surface)",
  border: "4px solid var(--foreground)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  fontFamily: "var(--font-pixel)",
  fontSize: "10px",
  cursor: "pointer",
};

/**
 * Default card with hover effect
 */
export const Default: Story = {
  render: (args) => (
    <PixelCard variant={args.variant} selected={args.selected} style={cardStyle}>
      <div style={{ fontSize: "32px", marginBottom: "8px" }}>🗡️</div>
      <div>SWORD</div>
      <div style={{ color: "var(--foreground-muted)", marginTop: "4px" }}>ATK +5</div>
    </PixelCard>
  ),
  args: {
    variant: "default",
    selected: false,
  },
};

/**
 * Multiple cards with hover effects
 */
export const HoverEffects: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "16px" }}>
      {[
        { emoji: "🗡️", name: "SWORD", stat: "ATK +5" },
        { emoji: "🛡️", name: "SHIELD", stat: "DEF +3" },
        { emoji: "🧪", name: "POTION", stat: "HP +50" },
        { emoji: "📜", name: "SCROLL", stat: "MAG +2" },
      ].map((item, i) => (
        <PixelCard key={i} variant="default" style={cardStyle}>
          <div style={{ fontSize: "32px", marginBottom: "8px" }}>{item.emoji}</div>
          <div>{item.name}</div>
          <div style={{ color: "var(--foreground-muted)", marginTop: "4px" }}>
            {item.stat}
          </div>
        </PixelCard>
      ))}
    </div>
  ),
};

/**
 * Selectable cards with selection state
 */
export const Selectable: Story = {
  render: () => {
    const [selected, setSelected] = useState<number | null>(null);

    return (
      <div style={{ display: "flex", gap: "16px" }}>
        {[
          { emoji: "⚔️", name: "WARRIOR" },
          { emoji: "🧙", name: "MAGE" },
          { emoji: "🗡️", name: "ROGUE" },
          { emoji: "🏹", name: "RANGER" },
        ].map((item, i) => (
          <PixelCard
            key={i}
            variant="selectable"
            selected={selected === i}
            onClick={() => setSelected(i)}
            style={{
              ...cardStyle,
              borderColor: selected === i ? "var(--accent)" : "var(--foreground)",
            }}
          >
            <div style={{ fontSize: "40px", marginBottom: "8px" }}>{item.emoji}</div>
            <div>{item.name}</div>
            {selected === i && (
              <div
                style={{
                  color: "var(--accent)",
                  marginTop: "8px",
                  fontSize: "8px",
                }}
              >
                SELECTED
              </div>
            )}
          </PixelCard>
        ))}
      </div>
    );
  },
};

/**
 * Fan spread for card hands
 */
export const FanSpread: Story = {
  render: () => {
    const cards = ["🂡", "🂢", "🂣", "🂤", "🂥"];

    return (
      <div style={{ padding: "40px" }}>
        <PixelCardFan>
          {cards.map((card, i) => (
            <PixelCard
              key={i}
              style={{
                ...cardStyle,
                backgroundColor: "#fff",
                color: "#000",
                fontSize: "48px",
                marginLeft: i > 0 ? "-40px" : "0",
              }}
            >
              {card}
            </PixelCard>
          ))}
        </PixelCardFan>
      </div>
    );
  },
};

/**
 * Grid layout for inventory
 */
export const InventoryGrid: Story = {
  render: () => {
    const items = [
      "🗡️", "🛡️", "🧪", "📜",
      "💎", "🔑", "🍖", "🏹",
      "⚗️", "📿", "🪄", "🎒",
    ];

    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "8px",
          padding: "16px",
          border: "4px solid var(--foreground)",
          backgroundColor: "var(--surface)",
        }}
      >
        {items.map((item, i) => (
          <PixelCard
            key={i}
            variant="grid"
            index={i}
            style={{
              width: "64px",
              height: "64px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              border: "2px solid var(--foreground-muted)",
              backgroundColor: "var(--background)",
              cursor: "pointer",
            }}
          >
            {item}
          </PixelCard>
        ))}
      </div>
    );
  },
};

/**
 * Draw animation from deck
 */
export const DrawFromDeck: Story = {
  render: () => {
    const [hand, setHand] = useState<string[]>([]);
    const deck = ["🂡", "🂢", "🂣", "🂤", "🂥", "🂦", "🂧"];

    const drawCard = () => {
      if (hand.length < 5) {
        const card = deck[hand.length];
        setHand([...hand, card]);
      }
    };

    const resetHand = () => setHand([]);

    return (
      <div style={{ textAlign: "center" }}>
        <div style={{ marginBottom: "24px", minHeight: "180px" }}>
          <AnimatePresence mode="popLayout">
            <div style={{ display: "flex", justifyContent: "center" }}>
              {hand.map((card, i) => (
                <PixelCard
                  key={`${card}-${i}`}
                  variant="fan"
                  index={i}
                  style={{
                    ...cardStyle,
                    backgroundColor: "#fff",
                    color: "#000",
                    fontSize: "40px",
                    marginLeft: i > 0 ? "-30px" : "0",
                  }}
                >
                  {card}
                </PixelCard>
              ))}
            </div>
          </AnimatePresence>
        </div>

        <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
          <button
            type="button"
            onClick={drawCard}
            disabled={hand.length >= 5}
            style={{
              padding: "8px 16px",
              fontFamily: "var(--font-pixel)",
              fontSize: "12px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--primary)",
              color: "var(--foreground)",
              cursor: hand.length >= 5 ? "not-allowed" : "pointer",
              opacity: hand.length >= 5 ? 0.5 : 1,
            }}
          >
            DRAW CARD
          </button>
          <button
            type="button"
            onClick={resetHand}
            style={{
              padding: "8px 16px",
              fontFamily: "var(--font-pixel)",
              fontSize: "12px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--surface)",
              color: "var(--foreground)",
              cursor: "pointer",
            }}
          >
            RESET
          </button>
        </div>
      </div>
    );
  },
};
