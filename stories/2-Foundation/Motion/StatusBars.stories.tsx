import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useEffect } from "react";
import { PixelStatusBar, PixelHealthBar, PixelSegmentBar } from "@mythxengine/glyphkit/motion";

/**
 * PixelStatusBar provides animated health bars, progress indicators, and segment-based displays.
 */
const meta: Meta<typeof PixelStatusBar> = {
  title: "2 Foundation/Motion/Status Bars",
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
        <PixelStatusBar value={30} max={80} fillColor="var(--info)" style={barStyle} />
      </div>

      <div style={barContainerStyle}>
        <div style={labelStyle}>EXP: 450/1000</div>
        <PixelStatusBar value={450} max={1000} fillColor="var(--warning)" style={barStyle} />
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
 * Cost preview — a push/resist's stress cost marked on the actor's own
 * stress bar. The `preview` segments after `value` flash in `--warning`
 * (stepped, two hard frames). The bar root carries `data-preview-count`
 * and `data-preview-overflow`.
 */
export const CostPreview: Story = {
  render: () => {
    const [cost, setCost] = useState(2);
    return (
      <div>
        <div style={labelStyle}>STRESS 3/8 · PUSH COSTS {cost}</div>
        <div style={{ color: "var(--foreground)", marginBottom: "16px" }}>
          <PixelSegmentBar value={3} max={8} preview={cost} gap={2} />
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setCost(n)}
              style={{
                padding: "8px 12px",
                fontFamily: "var(--font-pixel)",
                fontSize: "10px",
                border: "4px solid var(--foreground)",
                backgroundColor: cost === n ? "var(--primary)" : "var(--surface)",
                cursor: "pointer",
              }}
            >
              +{n}
            </button>
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Cost preview past max — value + preview > max. Every preview segment is
 * painted `--error` and the bar sets `data-preview-overflow="true"`, so the
 * app can label the choice "trauma certain".
 */
export const CostPreviewOverflow: Story = {
  render: () => (
    <div>
      <div style={{ ...labelStyle, color: "var(--error)" }}>
        STRESS 7/8 · RESIST COSTS 3 · TRAUMA CERTAIN
      </div>
      <div style={{ color: "var(--foreground)" }}>
        <PixelSegmentBar value={7} max={8} preview={3} gap={2} />
      </div>
    </div>
  ),
};

/**
 * Cost preview under prefers-reduced-motion. The preview is static (no
 * flash) — dashed outline only. Shown here with a custom `renderSegment`,
 * which receives `preview` / `previewOverflow` to style the segment
 * itself; turn on reduced motion in your OS to see the default segments
 * stop flashing in the stories above.
 */
export const CostPreviewReducedMotion: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div>
        <div style={labelStyle}>STRESS 4/8 · PUSH COSTS 2 (STATIC)</div>
        <PixelSegmentBar
          value={4}
          max={8}
          preview={2}
          gap={2}
          renderSegment={({ filled, index, preview, previewOverflow }) => (
            <div
              key={index}
              style={{
                width: "16px",
                height: "16px",
                backgroundColor: filled ? "var(--foreground)" : "transparent",
                border: `2px ${preview ? "dashed" : "solid"} ${
                  previewOverflow
                    ? "var(--error)"
                    : preview
                      ? "var(--warning)"
                      : "var(--foreground)"
                }`,
              }}
            />
          )}
        />
      </div>
      <div>
        <div style={{ ...labelStyle, color: "var(--error)" }}>
          STRESS 7/8 · RESIST COSTS 2 · TRAUMA CERTAIN (STATIC)
        </div>
        <PixelSegmentBar
          value={7}
          max={8}
          preview={2}
          gap={2}
          renderSegment={({ filled, index, preview, previewOverflow }) => (
            <div
              key={index}
              style={{
                width: "16px",
                height: "16px",
                backgroundColor: filled ? "var(--foreground)" : "transparent",
                border: `2px ${preview ? "dashed" : "solid"} ${
                  previewOverflow ? "var(--error)" : "var(--foreground)"
                }`,
              }}
            />
          )}
        />
      </div>
    </div>
  ),
};

/**
 * Load meter (#863 prototype C) — carried load as segments, no numbers.
 * `capacity` draws the capacity mark; `meter` makes the bar an ARIA meter
 * ("10 of 14").
 */
export const LoadMeter: Story = {
  render: () => (
    <div>
      <div style={labelStyle}>LOAD</div>
      <div style={{ color: "var(--foreground)" }}>
        <PixelSegmentBar value={10} max={14} capacity={14} meter={{ label: "Load" }} gap={2} />
      </div>
    </div>
  ),
};

/**
 * Load meter with the selected item's weight previewed. Pick an item: a
 * preview that would cross the capacity mark spills past it in `--error`
 * (`data-preview-overflow="true"`).
 */
export const LoadMeterWithPreview: Story = {
  render: () => {
    const items = [
      { name: "ROPE", weight: 1 },
      { name: "SHIELD", weight: 3 },
      { name: "ANVIL", weight: 6 },
    ];
    const [selected, setSelected] = useState(0);
    const item = items[selected]!;
    return (
      <div>
        <div style={labelStyle}>LOAD · {item.name}</div>
        <div style={{ color: "var(--foreground)", marginBottom: "16px" }}>
          <PixelSegmentBar
            value={11}
            max={14}
            capacity={14}
            preview={item.weight}
            meter={{ label: "Load" }}
            gap={2}
          />
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          {items.map((it, i) => (
            <button
              key={it.name}
              type="button"
              onClick={() => setSelected(i)}
              style={{
                padding: "8px 12px",
                fontFamily: "var(--font-pixel)",
                fontSize: "10px",
                border: "4px solid var(--foreground)",
                backgroundColor: selected === i ? "var(--primary)" : "var(--surface)",
                cursor: "pointer",
              }}
            >
              {it.name}
            </button>
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Over capacity — segments past the mark are hatched `--error` and the
 * root carries `data-over-capacity="true"`; the meter reads
 * "Over-encumbered, 16 of 14".
 */
export const LoadMeterOverCapacity: Story = {
  render: () => (
    <div>
      <div style={{ ...labelStyle, color: "var(--error)" }}>LOAD · OVER-ENCUMBERED</div>
      <div style={{ color: "var(--foreground)" }}>
        <PixelSegmentBar value={16} max={14} capacity={14} meter={{ label: "Load" }} gap={2} />
      </div>
    </div>
  ),
};

/**
 * Load meter under prefers-reduced-motion. The over-capacity hatch is a
 * static pattern, so nothing changes; the preview stops flashing and keeps
 * its dashed outline. Turn on reduced motion in your OS to compare.
 */
export const LoadMeterReducedMotion: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div>
        <div style={labelStyle}>LOAD · SHIELD (STATIC)</div>
        <div style={{ color: "var(--foreground)" }}>
          <PixelSegmentBar
            value={11}
            max={14}
            capacity={14}
            preview={3}
            meter={{ label: "Load" }}
            gap={2}
          />
        </div>
      </div>
      <div>
        <div style={{ ...labelStyle, color: "var(--error)" }}>LOAD · OVER-ENCUMBERED (STATIC)</div>
        <div style={{ color: "var(--foreground)" }}>
          <PixelSegmentBar value={16} max={14} capacity={14} meter={{ label: "Load" }} gap={2} />
        </div>
      </div>
    </div>
  ),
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
