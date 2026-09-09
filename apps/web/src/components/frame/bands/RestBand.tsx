"use client";

/**
 * Rest band — safe-haven recovery options with cost/effect columns,
 * plus the optional camp-event beat. Selection is controlled.
 */

import { Frame, Separator } from "@mythxengine/glyphkit";
import type { FrameRest } from "@mythxengine/types";

export function RestBand({
  rest,
  selectedId,
  onSelect,
  disabled = false,
}: {
  rest: FrameRest;
  selectedId?: string | null;
  onSelect?: (optionId: string) => void;
  disabled?: boolean;
}) {
  return (
    <Frame variant="default" title={`Safe Haven — ${rest.haven}`}>
      <div className="flex flex-col gap-1.5">
        {rest.options.map((o) => (
          <button
            key={o.id}
            disabled={disabled}
            onClick={() => onSelect?.(o.id)}
            className={`flex items-center justify-between gap-3 border-pixel px-2 py-1.5 text-left transition-none ${
              selectedId === o.id
                ? "border-[var(--accent)] bg-[var(--surface-elevated)]"
                : "border-[var(--foreground-muted)] bg-[var(--surface)]"
            }`}
          >
            <span className="font-pixel text-[9px] uppercase text-[var(--foreground)]">
              {o.label}
            </span>
            <span className="flex-1 text-right text-[10px] text-[var(--success)]">{o.effect}</span>
            <span className="text-[9px] text-[var(--foreground-muted)]">{o.cost || "—"}</span>
          </button>
        ))}
      </div>
      {rest.campEvent && (
        <>
          <Separator className="my-2" />
          <p className="text-[11px] italic leading-relaxed text-[var(--foreground-muted)]">
            ✦ {rest.campEvent}
          </p>
        </>
      )}
    </Frame>
  );
}
