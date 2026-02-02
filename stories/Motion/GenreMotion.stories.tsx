import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  // Fantasy variants
  chestOpenVariants,
  sparkleVariants,
  magicCastVariants,
  // Sci-Fi variants
  hologramVariants,
  terminalScanVariants,
  neonPulseVariants,
  // Paranoia variants
  computerEyeVariants,
  violationShakeVariants,
  clearanceGlowVariants,
  // Horror variants
  bloodDripVariants,
  heartbeatVariants,
  flickerVariants,
  // Dungeon variants
  torchGlowVariants,
  lootDropVariants,
  treasureGlowVariants,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * Genre-specific animation variants for each theme.
 */
const meta: Meta = {
  title: "Motion/Genre Variants",
  parameters: {
    layout: "centered",
  },
};

export default meta;

const boxStyle: React.CSSProperties = {
  width: "100px",
  height: "100px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "40px",
  border: "4px solid var(--foreground)",
  backgroundColor: "var(--surface)",
};

const labelStyle: React.CSSProperties = {
  fontFamily: "var(--font-pixel)",
  fontSize: "10px",
  marginTop: "8px",
  textAlign: "center" as const,
  color: "var(--foreground-muted)",
};

/**
 * Fantasy theme animations
 */
export const Fantasy: StoryObj = {
  render: () => {
    const [chestOpen, setChestOpen] = useState(false);
    const [showSparkle, setShowSparkle] = useState(true);
    const [casting, setCasting] = useState(false);

    return (
      <div>
        <h2
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "14px",
            marginBottom: "24px",
            color: "var(--accent)",
          }}
        >
          ⚔️ KINGDOM QUEST
        </h2>

        <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
          {/* Chest */}
          <div>
            <motion.div
              style={boxStyle}
              variants={chestOpenVariants}
              animate={chestOpen ? "opening" : "closed"}
              onClick={() => setChestOpen(!chestOpen)}
            >
              {chestOpen ? "📦" : "🎁"}
            </motion.div>
            <div style={labelStyle}>Chest (click)</div>
          </div>

          {/* Sparkle */}
          <div>
            <div style={{ ...boxStyle, position: "relative" }}>
              💎
              <AnimatePresence>
                {showSparkle && (
                  <motion.div
                    style={{
                      position: "absolute",
                      top: "10px",
                      right: "10px",
                      fontSize: "16px",
                    }}
                    variants={sparkleVariants}
                    initial="idle"
                    animate="sparkle"
                    exit="idle"
                  >
                    ✨
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div style={labelStyle}>
              Item sparkle
              <button
                type="button"
                onClick={() => setShowSparkle(!showSparkle)}
                style={{ marginLeft: "8px", fontSize: "8px" }}
              >
                {showSparkle ? "OFF" : "ON"}
              </button>
            </div>
          </div>

          {/* Magic cast */}
          <div>
            <div style={{ ...boxStyle, position: "relative" }}>
              🧙
              <AnimatePresence>
                {casting && (
                  <motion.div
                    style={{
                      position: "absolute",
                      fontSize: "60px",
                      color: "var(--warning)",
                    }}
                    variants={magicCastVariants}
                    initial="idle"
                    animate="cast"
                    onAnimationComplete={() => setCasting(false)}
                  >
                    ⭐
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div style={labelStyle}>
              <button type="button" onClick={() => setCasting(true)} style={{ fontSize: "8px" }}>
                CAST SPELL
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  },
};

/**
 * Sci-Fi theme animations
 */
export const SciFi: StoryObj = {
  render: () => (
    <div>
      <h2
        style={{
          fontFamily: "var(--font-pixel)",
          fontSize: "14px",
          marginBottom: "24px",
          color: "var(--info)",
        }}
      >
        🖥️ NEON TERMINAL
      </h2>

      <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
        {/* Hologram */}
        <div>
          <motion.div
            style={{ ...boxStyle, color: "var(--info)" }}
            variants={hologramVariants}
            initial="stable"
            animate="flicker"
          >
            👤
          </motion.div>
          <div style={labelStyle}>Hologram flicker</div>
        </div>

        {/* Terminal scan */}
        <div>
          <div style={{ ...boxStyle, position: "relative", overflow: "hidden" }}>
            <span style={{ fontSize: "10px", fontFamily: "var(--font-pixel)" }}>
              DATA_001
            </span>
            <motion.div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                height: "4px",
                backgroundColor: "var(--info)",
                opacity: 0.5,
              }}
              variants={terminalScanVariants}
              initial="idle"
              animate="scan"
            />
          </div>
          <div style={labelStyle}>Terminal scan</div>
        </div>

        {/* Neon pulse */}
        <div>
          <motion.div
            style={{
              ...boxStyle,
              borderColor: "var(--accent)",
              color: "var(--accent)",
            }}
            variants={neonPulseVariants}
            initial="dim"
            animate="pulse"
          >
            ⚡
          </motion.div>
          <div style={labelStyle}>Neon pulse</div>
        </div>
      </div>
    </div>
  ),
};

/**
 * Paranoia theme animations
 */
export const Paranoia: StoryObj = {
  render: () => {
    const [violation, setViolation] = useState(false);

    return (
      <div>
        <h2
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "14px",
            marginBottom: "24px",
            color: "var(--error)",
          }}
        >
          👁️ ALPHA COMPLEX
        </h2>

        <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
          {/* Computer eye */}
          <div>
            <motion.div
              style={{ ...boxStyle, backgroundColor: "#1a0000", color: "#ff0000" }}
              variants={computerEyeVariants}
              initial="idle"
              animate="watching"
            >
              👁️
            </motion.div>
            <div style={labelStyle}>Computer watching</div>
          </div>

          {/* Violation shake */}
          <div>
            <motion.div
              style={{ ...boxStyle, borderColor: "#ff0000" }}
              variants={violationShakeVariants}
              animate={violation ? "violation" : "stable"}
              onAnimationComplete={() => setViolation(false)}
            >
              ⚠️
            </motion.div>
            <div style={labelStyle}>
              <button
                type="button"
                onClick={() => setViolation(true)}
                style={{
                  fontSize: "8px",
                  backgroundColor: "#ff0000",
                  color: "#fff",
                }}
              >
                TREASON!
              </button>
            </div>
          </div>

          {/* Clearance glow */}
          <div style={{ display: "flex", gap: "8px" }}>
            {(["infrared", "red", "orange", "yellow", "green", "blue"] as const).map(
              (level) => (
                <motion.div
                  key={level}
                  style={{
                    width: "24px",
                    height: "24px",
                    border: "2px solid var(--foreground)",
                  }}
                  variants={clearanceGlowVariants}
                  animate={level}
                />
              )
            )}
          </div>
        </div>
      </div>
    );
  },
};

/**
 * Horror theme animations
 */
export const Horror: StoryObj = {
  render: () => (
    <div>
      <h2
        style={{
          fontFamily: "var(--font-pixel)",
          fontSize: "14px",
          marginBottom: "24px",
          color: "var(--error)",
        }}
      >
        🌙 SHADOW REALM
      </h2>

      <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
        {/* Blood drip */}
        <div>
          <div style={{ ...boxStyle, position: "relative", overflow: "hidden" }}>
            <span style={{ fontSize: "20px" }}>BLOOD</span>
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                style={{
                  position: "absolute",
                  top: 0,
                  left: `${20 + i * 30}px`,
                  width: "8px",
                  backgroundColor: "#880000",
                  borderRadius: "0 0 4px 4px",
                }}
                variants={bloodDripVariants}
                initial="idle"
                animate="drip"
                custom={i * 0.5}
              />
            ))}
          </div>
          <div style={labelStyle}>Blood drip</div>
        </div>

        {/* Heartbeat */}
        <div>
          <motion.div
            style={{ ...boxStyle, color: "#880000" }}
            variants={heartbeatVariants}
            initial="calm"
            animate="beating"
          >
            ❤️
          </motion.div>
          <div style={labelStyle}>Heartbeat</div>
        </div>

        {/* Flicker */}
        <div>
          <motion.div
            style={{ ...boxStyle }}
            variants={flickerVariants}
            initial="steady"
            animate="flicker"
          >
            💡
          </motion.div>
          <div style={labelStyle}>Light flicker</div>
        </div>
      </div>
    </div>
  ),
};

/**
 * Dungeon theme animations
 */
export const Dungeon: StoryObj = {
  render: () => {
    const [showLoot, setShowLoot] = useState(false);

    return (
      <div>
        <h2
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "14px",
            marginBottom: "24px",
            color: "var(--warning)",
          }}
        >
          🏰 DEEP DUNGEON
        </h2>

        <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
          {/* Torch glow */}
          <div>
            <motion.div
              style={{ ...boxStyle }}
              variants={torchGlowVariants}
              initial="off"
              animate="lit"
            >
              🔥
            </motion.div>
            <div style={labelStyle}>Torch glow</div>
          </div>

          {/* Treasure glow */}
          <div>
            <motion.div
              style={{ ...boxStyle }}
              variants={treasureGlowVariants}
              initial="dormant"
              animate="glowing"
            >
              📦
            </motion.div>
            <div style={labelStyle}>Treasure glow</div>
          </div>

          {/* Loot drop */}
          <div>
            <div style={{ ...boxStyle, position: "relative" }}>
              🧌
              <AnimatePresence>
                {showLoot && (
                  <motion.div
                    style={{
                      position: "absolute",
                      bottom: "-10px",
                      fontSize: "20px",
                    }}
                    variants={lootDropVariants}
                    initial="falling"
                    animate="dropped"
                    exit="collected"
                    onAnimationComplete={() =>
                      setTimeout(() => setShowLoot(false), 1000)
                    }
                  >
                    💰
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div style={labelStyle}>
              <button
                type="button"
                onClick={() => setShowLoot(true)}
                disabled={showLoot}
                style={{ fontSize: "8px" }}
              >
                DROP LOOT
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  },
};

/**
 * All genres overview
 */
export const AllGenres: StoryObj = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "48px" }}>
      <div
        style={{
          fontFamily: "var(--font-pixel)",
          fontSize: "12px",
          textAlign: "center",
          marginBottom: "16px",
        }}
      >
        Genre-specific animations match each theme's aesthetic
      </div>

      {/* Quick preview of each */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "24px" }}>
        <div style={{ textAlign: "center" }}>
          <motion.div
            style={{ ...boxStyle, width: "80px", height: "80px", margin: "0 auto" }}
            variants={sparkleVariants}
            initial="idle"
            animate="sparkle"
          >
            ⚔️
          </motion.div>
          <div style={{ ...labelStyle, color: "var(--accent)" }}>Fantasy</div>
        </div>

        <div style={{ textAlign: "center" }}>
          <motion.div
            style={{
              ...boxStyle,
              width: "80px",
              height: "80px",
              margin: "0 auto",
              color: "var(--info)",
            }}
            variants={hologramVariants}
            initial="stable"
            animate="flicker"
          >
            🤖
          </motion.div>
          <div style={{ ...labelStyle, color: "var(--info)" }}>Sci-Fi</div>
        </div>

        <div style={{ textAlign: "center" }}>
          <motion.div
            style={{
              ...boxStyle,
              width: "80px",
              height: "80px",
              margin: "0 auto",
              color: "#ff0000",
            }}
            variants={computerEyeVariants}
            initial="idle"
            animate="watching"
          >
            👁️
          </motion.div>
          <div style={{ ...labelStyle, color: "#ff0000" }}>Paranoia</div>
        </div>

        <div style={{ textAlign: "center" }}>
          <motion.div
            style={{
              ...boxStyle,
              width: "80px",
              height: "80px",
              margin: "0 auto",
              color: "#880000",
            }}
            variants={heartbeatVariants}
            initial="calm"
            animate="racing"
          >
            💀
          </motion.div>
          <div style={{ ...labelStyle, color: "#880000" }}>Horror</div>
        </div>

        <div style={{ textAlign: "center" }}>
          <motion.div
            style={{
              ...boxStyle,
              width: "80px",
              height: "80px",
              margin: "0 auto",
            }}
            variants={torchGlowVariants}
            initial="off"
            animate="lit"
          >
            🏰
          </motion.div>
          <div style={{ ...labelStyle, color: "var(--warning)" }}>Dungeon</div>
        </div>
      </div>
    </div>
  ),
};
