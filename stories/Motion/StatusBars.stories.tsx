import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useEffect } from "react";
import {
  PixelStatusBar,
  PixelHealthBar,
  PixelSegmentBar,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelStatusBar provides animated health bars, progress indicators, and segment-based displays.
 */
const meta: Meta<typeof PixelStatusBar> = {
  title: "Motion/Status Bars",
  component: PixelStatusBar,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    value: {
      control: { type: "range", min: 0, max: 100, step: 1 },
      description: "Current value",
    },
    max: {
      control: { type: "number" },
      description: "Maximum value",
    },
    showLowWarning: {
      control: "boolean",
      description: "Show low health warning animation",
    },
    lowThreshold: {
      control: { type: "range", min: 0, max: 50, step: 5 },
      description: "Low health threshold (%)",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelStatusBar>;

const barContainerStyle: React.CSSProperties = {
  width: "200px",
};

const barStyle: React.CSSProperties = {
  height: "20px",
  border: "4px solid var(--foreground)",
};

const labelStyle: React.CSSProperties = {
  fontFamily: "var(--font-pixel)",
  fontSize: "10px",
  marginBottom: "4px",
  color: "var(--foreground)",
};

/**
 * Interactive health bar with controls
 */
export const Interactive: Story = {
  render: (args) => (
    <div style={barContainerStyle}>
      <div style={labelStyle}>
        HP: {args.value}/{args.max}
      </div>
      <PixelStatusBar
        value={args.value}
        max={args.max}
        showLowWarning={args.showLowWarning}
        lowThreshold={args.lowThreshold}
        fillColor="var(--success)"
        style={barStyle}
      />
    </div>
  ),
  args: {
    value: 75,
    max: 100,
    showLowWarning: true,
    lowThreshold: 25,
  },
};

/**
 * Multiple stat bars like in an RPG
 */
export const RPGStats: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={barContainerStyle}>
        <div style={labelStyle}>HP: 65/100</div>
        <PixelStatusBar
          value={65}
          max={100}
          fillColor="var(--success)"
          showLowWarning
          style={barStyle}
        />
      </div>

      <div style={barContainerStyle}>
        <div style={labelStyle}>MP: 30/80</div>
        <PixelStatusBar
          value={30}
          max={80}
          fillColor="var(--info)"
          style={barStyle}
        />
      </div>

      <div style={barContainerStyle}>
        <div style={labelStyle}>EXP: 450/1000</div>
        <PixelStatusBar
          value={450}
          max={1000}
          fillColor="var(--warning)"
          style={barStyle}
        />
      </div>

      <div style={barContainerStyle}>
        <div style={labelStyle}>STAMINA: 8/100</div>
        <PixelStatusBar
          value={8}
          max={100}
          fillColor="var(--error)"
          showLowWarning
          lowThreshold={20}
          criticalThreshold={10}
          style={barStyle}
        />
      </div>
    </div>
  ),
};

/**
 * Health bar with damage flash
 */
export const DamageFlash: Story = {
  render: () => {
    const [hp, setHp] = useState(100);
    const [damaged, setDamaged] = useState(false);
    const [criticalDamage, setCriticalDamage] = useState(false);

    const takeDamage = (amount: number, critical = false) => {
      setHp((prev) => Math.max(0, prev - amount));
      setDamaged(true);
      setCriticalDamage(critical);
      setTimeout(() => {
        setDamaged(false);
        setCriticalDamage(false);
      }, 300);
    };

    const heal = () => {
      setHp((prev) => Math.min(100, prev + 30));
    };

    return (
      <div>
        <div style={{ ...barContainerStyle, width: "240px", marginBottom: "24px" }}>
          <div style={labelStyle}>HP: {hp}/100</div>
          <PixelHealthBar
            value={hp}
            max={100}
            damaged={damaged}
            criticalDamage={criticalDamage}
            fillColor="var(--success)"
            showLowWarning
            style={barStyle}
          />
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={() => takeDamage(10)}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--error)",
              cursor: "pointer",
            }}
          >
            -10 DMG
          </button>
          <button
            type="button"
            onClick={() => takeDamage(25, true)}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--error)",
              cursor: "pointer",
            }}
          >
            -25 CRIT!
          </button>
          <button
            type="button"
            onClick={heal}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--success)",
              cursor: "pointer",
            }}
          >
            +30 HEAL
          </button>
        </div>
      </div>
    );
  },
};

/**
 * Segment-based health (like Zelda hearts)
 */
export const SegmentedHealth: Story = {
  render: () => {
    const [hearts, setHearts] = useState(5);
    const maxHearts = 8;

    return (
      <div>
        <div style={{ marginBottom: "16px" }}>
          <PixelSegmentBar
            value={hearts}
            max={maxHearts}
            renderSegment={({ filled, index }) => (
              <span
                key={index}
                style={{
                  fontSize: "24px",
                  opacity: filled ? 1 : 0.3,
                  transition: "opacity 0.1s",
                }}
              >
                {filled ? "❤️" : "🖤"}
              </span>
            )}
          />
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setHearts((h) => Math.max(0, h - 1))}
            disabled={hearts === 0}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--error)",
              cursor: hearts === 0 ? "not-allowed" : "pointer",
              opacity: hearts === 0 ? 0.5 : 1,
            }}
          >
            DAMAGE
          </button>
          <button
            type="button"
            onClick={() => setHearts((h) => Math.min(maxHearts, h + 1))}
            disabled={hearts === maxHearts}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--success)",
              cursor: hearts === maxHearts ? "not-allowed" : "pointer",
              opacity: hearts === maxHearts ? 0.5 : 1,
            }}
          >
            HEAL
          </button>
        </div>
      </div>
    );
  },
};

/**
 * Animated progress loading
 */
export const LoadingProgress: Story = {
  render: () => {
    const [progress, setProgress] = useState(0);
    const [isLoading, setIsLoading] = useState(false);

    const startLoading = () => {
      setIsLoading(true);
      setProgress(0);
    };

    useEffect(() => {
      if (isLoading && progress < 100) {
        const timer = setTimeout(() => {
          setProgress((p) => Math.min(100, p + Math.random() * 15 + 5));
        }, 200);
        return () => clearTimeout(timer);
      } else if (progress >= 100) {
        setIsLoading(false);
      }
    }, [isLoading, progress]);

    return (
      <div style={{ width: "280px" }}>
        <div style={labelStyle}>
          {isLoading
            ? `LOADING... ${Math.floor(progress)}%`
            : progress >= 100
              ? "COMPLETE!"
              : "READY"}
        </div>
        <PixelStatusBar
          value={progress}
          max={100}
          fillColor="var(--info)"
          style={{ ...barStyle, marginBottom: "16px" }}
        />
        <button
          type="button"
          onClick={startLoading}
          disabled={isLoading}
          style={{
            padding: "8px 16px",
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            border: "4px solid var(--foreground)",
            backgroundColor: "var(--primary)",
            cursor: isLoading ? "not-allowed" : "pointer",
            opacity: isLoading ? 0.5 : 1,
          }}
        >
          {isLoading ? "LOADING..." : "START LOAD"}
        </button>
      </div>
    );
  },
};

/**
 * Boss health bar
 */
export const BossHealthBar: Story = {
  render: () => {
    const [bossHp, setBossHp] = useState(1000);
    const maxHp = 1000;

    return (
      <div
        style={{
          width: "400px",
          padding: "16px",
          backgroundColor: "var(--surface)",
          border: "4px solid var(--error)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: "8px",
          }}
        >
          <span style={{ ...labelStyle, color: "var(--error)", fontSize: "12px" }}>
            ☠️ DARK LORD
          </span>
          <span style={labelStyle}>
            {bossHp}/{maxHp}
          </span>
        </div>

        <PixelStatusBar
          value={bossHp}
          max={maxHp}
          fillColor="var(--error)"
          backgroundColor="var(--background)"
          showLowWarning
          lowThreshold={30}
          criticalThreshold={10}
          style={{
            height: "24px",
            border: "4px solid var(--foreground)",
          }}
        />

        <div style={{ marginTop: "16px", display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setBossHp((h) => Math.max(0, h - 50))}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--primary)",
              cursor: "pointer",
            }}
          >
            ATTACK!
          </button>
          <button
            type="button"
            onClick={() => setBossHp(maxHp)}
            style={{
              padding: "8px 12px",
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              border: "4px solid var(--foreground)",
              backgroundColor: "var(--surface)",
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
