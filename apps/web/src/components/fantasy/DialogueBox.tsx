"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export interface DialogueBoxProps {
  /** Speaker name */
  speaker?: string;
  /** Dialogue text */
  text: string;
  /**
   * Speaker portrait image URL. Image-only — emoji / glyph fallbacks
   * were removed because dialogue cards in chat are meant to render
   * the speaker's pack-bundled portrait image alongside the prose, not
   * a generic placeholder. If no URL is provided the portrait box is
   * omitted entirely.
   */
  portrait?: string;
  /** Which side to show the portrait on (default: "left") */
  portraitSide?: "left" | "right";
  /** Typing speed in ms per character */
  typingSpeed?: number;
  /** Show continue indicator */
  showContinue?: boolean;
  /** Callback when text is fully revealed */
  onComplete?: () => void;
  /**
   * Skip the typewriter and show the full `text` prop verbatim. **Defaults
   * to `true`** — production usage (chat / game loop) feeds this component
   * with text that's already streaming from the LLM, so a second character-
   * by-character reveal would race the upstream stream and render wonky.
   * Storybook stories explicitly pass `instant={false}` to demo the
   * typewriter effect.
   */
  instant?: boolean;
  /** Additional class names */
  className?: string;
}

/**
 * DialogueBox - NPC dialogue with typewriter effect
 *
 * Classic RPG dialogue box with character portrait, speaker name,
 * and typewriter text animation. Pixel-perfect styling.
 *
 * @example
 * ```tsx
 * <DialogueBox
 *   speaker="Elder Sage"
 *   portrait="\uD83E\uDDD9"
 *   text="Welcome, brave adventurer. The kingdom needs your help..."
 *   onComplete={() => console.log("Done")}
 * />
 * ```
 */
export function DialogueBox({
  speaker,
  text,
  portrait,
  portraitSide = "left",
  typingSpeed = 30,
  showContinue = true,
  onComplete,
  instant = true,
  className,
}: DialogueBoxProps) {
  const safeText = text ?? "";
  const [displayedText, setDisplayedText] = useState(instant ? safeText : "");
  const [isComplete, setIsComplete] = useState(instant);

  useEffect(() => {
    if (instant || !safeText) {
      setDisplayedText(safeText);
      setIsComplete(true);
      return;
    }

    setDisplayedText("");
    setIsComplete(false);

    let index = 0;
    const intervalId = setInterval(() => {
      if (index < safeText.length) {
        setDisplayedText(safeText.slice(0, index + 1));
        index++;
      } else {
        clearInterval(intervalId);
        setIsComplete(true);
        onComplete?.();
      }
    }, typingSpeed);

    return () => clearInterval(intervalId);
  }, [safeText, typingSpeed, instant, onComplete]);

  return (
    <div
      className={cn("border-4 border-double shadow-pixel-raised", className)}
      style={{
        background: "var(--surface)",
        borderColor: "var(--accent)",
      }}
    >
      <div className={cn("flex gap-4 p-4", portraitSide === "right" && "flex-row-reverse")}>
        {/* Portrait — image only. Accepts absolute URLs (https://…) and
            site-relative URLs (/api/media/…) emitted by the world-pack
            media manifest. Non-URL strings are ignored to avoid
            rendering stray emoji fallbacks. */}
        {portrait && (portrait.startsWith("http") || portrait.startsWith("/")) && (
          <div
            className="w-16 h-16 flex items-center justify-center border-2 flex-shrink-0 overflow-hidden"
            style={{
              background: "var(--surface-elevated)",
              borderColor: "var(--primary)",
            }}
          >
            <img
              src={portrait}
              alt={speaker || "Speaker"}
              className="w-full h-full object-cover"
              style={{ imageRendering: "pixelated" }}
            />
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Speaker name */}
          {speaker && (
            <div
              className="font-pixel text-[10px] uppercase mb-2"
              style={{ color: "var(--accent)" }}
            >
              {speaker}
            </div>
          )}

          {/* Dialogue text */}
          <div
            className="text-[length:var(--typo-body)] leading-relaxed"
            style={{ color: "var(--foreground)" }}
          >
            {displayedText}
            {!isComplete && (
              <span
                className="inline-block w-2 h-4 ml-1 animate-pixel-blink"
                style={{ background: "var(--foreground)" }}
              />
            )}
          </div>

          {/* Continue indicator */}
          {showContinue && isComplete && (
            <div className="mt-3 flex justify-end">
              <span
                className="font-pixel text-[8px] animate-pixel-bounce"
                style={{ color: "var(--foreground-muted)" }}
              >
                \u25BC CONTINUE
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DialogueBox;
