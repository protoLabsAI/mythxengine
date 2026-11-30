"use client";

/**
 * Dialogue band — NPC speech with typewriter reveal and response
 * choices. Responses appear once the text completes (click to skip).
 */

import { Badge, useTypewriter } from "@mythxengine/glyphkit";
import type { FrameDialogue } from "@mythxengine/types";
import { FramePortrait } from "../InitialsAvatar";

export function DialogueBand({
  dialogue,
  selectedId,
  onRespond,
  disabled = false,
  reveal = true,
}: {
  dialogue: FrameDialogue;
  selectedId?: string | null;
  onRespond?: (responseId: string) => void;
  disabled?: boolean;
  /** Type the line out; false shows it (and its responses) at once, settled. */
  reveal?: boolean;
}) {
  const tw = useTypewriter(dialogue.text, 3, reveal);
  return (
    <div
      className="border-pixel-thick border-[var(--accent)] bg-[var(--surface)] p-3"
      onClick={tw.skip}
    >
      <div className="flex gap-3">
        <FramePortrait
          url={dialogue.npcPortraitUrl}
          name={dialogue.npcName}
          size={56}
          className="border-pixel border-[var(--accent)]"
        />
        <div className="min-w-0 flex-1">
          <div className="font-pixel text-[10px] uppercase tracking-wider text-[var(--accent)]">
            {dialogue.npcName}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--foreground)]">
            {tw.visible}
            {!tw.done && <span className="animate-pulse text-[var(--accent)]">▌</span>}
          </p>
        </div>
      </div>
      {tw.done && (
        <div className="mt-3 flex flex-col gap-1.5">
          {dialogue.responses.map((r) => (
            <button
              key={r.id}
              disabled={disabled}
              aria-pressed={selectedId === r.id}
              onClick={(e) => {
                e.stopPropagation();
                onRespond?.(r.id);
              }}
              className={`flex items-center gap-2 border-pixel px-2 py-1.5 text-left text-[12px] transition-none ${
                selectedId === r.id
                  ? "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                  : "border-[var(--foreground-muted)] text-[var(--foreground)] hover:border-[var(--accent)]"
              }`}
            >
              <span className="font-pixel text-[9px] text-[var(--accent)]">▸</span>
              <span className="flex-1">{r.text}</span>
              {r.tone && (
                <Badge variant="outline" className="!px-1 !py-0 !text-[8px]">
                  {r.tone}
                </Badge>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
