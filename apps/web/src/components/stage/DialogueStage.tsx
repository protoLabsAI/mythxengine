"use client";

import { useCallback, useState, useRef } from "react";
import { DialogueBox, PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { DialogueContent } from "./types";

export interface DialogueStageProps {
  /** Dialogue content */
  content: DialogueContent;
  /** Callback when a response is selected */
  onSelectResponse?: (response: string) => void;
  /** Pre-selected response (from saved tool output, shown on reload/for other players) */
  selectedResponse?: string;
  /** Player name for the response bubble */
  playerName?: string;
  /** Player portrait image URL (image-only — emoji fallbacks were removed). */
  playerPortrait?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * DialogueStage - NPC conversation display
 *
 * Classic RPG dialogue box archetype. Shows NPC portrait (optional),
 * name, dialogue text with typewriter effect, and response options.
 * After selecting a response (preset or custom), the dialogue stays
 * open with the player's response appended as a reply bubble.
 */
export function DialogueStage({
  content,
  onSelectResponse,
  selectedResponse: initialSelectedResponse,
  playerName = "You",
  playerPortrait,
  className,
}: DialogueStageProps) {
  const { npcName, portrait, text, responses } = content;
  const [selectedResponse, setSelectedResponse] = useState<string | null>(
    initialSelectedResponse ?? null
  );
  const [customText, setCustomText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelectResponse = useCallback(
    (response: string) => {
      setSelectedResponse(response);
      onSelectResponse?.(response);
    },
    [onSelectResponse]
  );

  const handleCustomSubmit = useCallback(() => {
    const trimmed = customText.trim();
    if (!trimmed) return;
    setSelectedResponse(trimmed);
    setCustomText("");
    onSelectResponse?.(trimmed);
  }, [customText, onSelectResponse]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleCustomSubmit();
      }
    },
    [handleCustomSubmit]
  );

  return (
    <div className={cn("flex-1 flex flex-col", className)}>
      {/* Dialogue box */}
      <PixelMotion
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
        className="px-4"
      >
        <DialogueBox
          speaker={npcName}
          portrait={portrait}
          portraitSide="right"
          text={text}
          typingSpeed={30}
          showContinue={false}
        />
      </PixelMotion>

      {/* Player response bubble (shown after selection) */}
      {selectedResponse && (
        <PixelMotion
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          steps={4}
          duration="fast"
          className="px-4 pt-2"
        >
          <DialogueBox
            speaker={playerName}
            portrait={playerPortrait}
            text={selectedResponse}
            typingSpeed={15}
            showContinue={false}
            instant
            className="border-[var(--primary)]"
          />
        </PixelMotion>
      )}

      {/* Response options (hidden after selection) */}
      {!selectedResponse && responses && responses.length > 0 && (
        <PixelMotion
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          steps={4}
          duration="fast"
          className="px-4 pt-2 pb-4"
        >
          <PixelWindow variant="simple">
            <div className="space-y-1">
              {responses.map((response, i) => (
                <PixelMotion
                  key={i}
                  as="button"
                  steps={4}
                  duration="fast"
                  whileHover={{ x: 4 }}
                  className={cn(
                    "w-full text-left p-2",
                    "font-pixel text-[10px]",
                    "transition-none",
                    "hover:bg-[var(--surface-elevated)]"
                  )}
                  style={{ color: "var(--foreground)" }}
                  onClick={() => handleSelectResponse(response)}
                >
                  <span style={{ color: "var(--accent)" }}>▸</span> {response}
                </PixelMotion>
              ))}

              {/* Custom response input */}
              <div className="flex items-center gap-2 p-2 pt-3 mt-1 border-t border-[var(--foreground-muted)]/20">
                <span
                  className="font-pixel text-[10px] flex-shrink-0"
                  style={{ color: "var(--accent)" }}
                >
                  ▸
                </span>
                <input
                  ref={inputRef}
                  type="text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Say something else..."
                  className={cn(
                    "flex-1 bg-transparent border-none outline-none",
                    "font-pixel text-[10px]",
                    "placeholder:text-[var(--foreground-muted)]/50"
                  )}
                  style={{ color: "var(--foreground)" }}
                />
                {customText.trim() && (
                  <button
                    onClick={handleCustomSubmit}
                    className="font-pixel text-[8px] uppercase px-2 py-1 border border-[var(--accent)]/40 hover:bg-[var(--surface-elevated)]"
                    style={{ color: "var(--accent)" }}
                  >
                    Send
                  </button>
                )}
              </div>
            </div>
          </PixelWindow>
        </PixelMotion>
      )}
    </div>
  );
}

export default DialogueStage;
