"use client";

import { useCallback } from "react";
import { DialogueBox, PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { DialogueContent } from "./types";

export interface DialogueStageProps {
  /** Dialogue content */
  content: DialogueContent;
  /** Callback when a response is selected */
  onSelectResponse?: (response: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * DialogueStage - NPC conversation display
 *
 * Classic RPG dialogue box archetype. Shows NPC portrait (optional),
 * name, dialogue text with typewriter effect, and response options.
 *
 * @example
 * ```tsx
 * <DialogueStage
 *   content={{
 *     npcId: "elder_sage",
 *     npcName: "Elder Sage",
 *     portrait: "wizard",
 *     text: "Welcome, brave adventurer...",
 *     responses: ["Tell me more", "I must go"]
 *   }}
 *   onSelectResponse={(r) => handleResponse(r)}
 * />
 * ```
 */
export function DialogueStage({
  content,
  onSelectResponse,
  className,
}: DialogueStageProps) {
  const { npcName, portrait, text, responses } = content;

  const handleSelectResponse = useCallback(
    (response: string) => {
      onSelectResponse?.(response);
    },
    [onSelectResponse]
  );

  return (
    <div className={cn("flex-1 flex flex-col", className)}>
      {/* NPC portrait area (if provided) */}
      {portrait && (
        <PixelMotion
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          steps={4}
          duration="fast"
          className="flex-1 flex items-end justify-center pb-4"
        >
          {portrait.startsWith("http") ? (
            <img
              src={portrait}
              alt={npcName}
              className="max-h-48"
              style={{ imageRendering: "pixelated" }}
            />
          ) : (
            <span className="text-6xl">{portrait}</span>
          )}
        </PixelMotion>
      )}

      {/* Spacer if no portrait */}
      {!portrait && <div className="flex-1" />}

      {/* Dialogue box - bottom docked */}
      <PixelMotion
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
        className="px-4"
      >
        <DialogueBox
          speaker={npcName}
          portrait={portrait ? undefined : "💬"}
          text={text}
          typingSpeed={30}
          showContinue={!responses || responses.length === 0}
        />
      </PixelMotion>

      {/* Response options */}
      {responses && responses.length > 0 && (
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
            </div>
          </PixelWindow>
        </PixelMotion>
      )}
    </div>
  );
}

export default DialogueStage;
