"use client";

/**
 * World panel — bottom half of the frame surface's right column.
 * Location, game time, and active clocks (ClockSnapshot shapes from
 * the projection). Scrolls internally; parent owns its height.
 */

import { Frame } from "@mythxengine/glyphkit";
import { PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import type { ClockSnapshot, TimeSnapshot } from "@mythxengine/types";

export function WorldPanel({
  clocks,
  location,
  time,
  title = "World",
  className,
}: {
  clocks: ClockSnapshot[];
  location: string | null;
  time?: TimeSnapshot;
  title?: string;
  className?: string;
}) {
  return (
    <Frame variant="default" title={title} fillContent className={className}>
      <div className="flex h-full flex-col gap-2 overflow-y-auto">
        <div className="break-words text-[10px] leading-snug text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
          <span className="font-pixel text-[8px] uppercase text-[var(--foreground)]">Where </span>
          {location ?? "Unknown"}
          {time && (
            <div className="mt-0.5 font-pixel text-[8px] text-[var(--foreground-muted)]">
              {time.formatted}
            </div>
          )}
        </div>
        {clocks.length === 0 ? (
          <span className="text-[10px] italic text-[var(--foreground-muted)]">
            No clocks running.
          </span>
        ) : (
          clocks.map((c) => {
            // One stage from doom. The feel-report's §(b)5 point is that a
            // clock about to land should be legible at a glance, not only
            // in the tick line of the beat that advanced it — the player
            // needs to feel it standing there between turns.
            const critical = !c.paused && c.segments > 0 && c.filled >= c.segments - 1;
            return (
              <div
                key={c.id}
                className={`flex flex-col gap-1 ${
                  critical ? "border-pixel border-[var(--error)] p-1.5" : ""
                }`}
                title={c.doom}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`min-w-0 truncate font-pixel text-[8px] uppercase ${
                      critical
                        ? "animate-pulse text-[var(--error)]"
                        : "text-[var(--foreground-muted)]"
                    }`}
                  >
                    {c.name}
                    {c.paused ? " ⏸" : ""}
                  </span>
                  <span
                    className={`flex-shrink-0 font-pixel text-[8px] ${
                      critical ? "text-[var(--error)]" : "text-[var(--foreground-muted)]"
                    }`}
                  >
                    {c.filled}/{c.segments}
                  </span>
                </div>
                <PixelSegmentBar
                  value={c.filled}
                  max={c.segments}
                  gap={2}
                  className="text-[var(--error)] [&>div]:!h-2.5 [&>div]:!w-2.5"
                />
                {critical && (
                  <span className="font-pixel text-[7px] uppercase tracking-widest text-[var(--error)]">
                    {c.filled >= c.segments ? "◆ doom" : "◆ one stage left"}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </Frame>
  );
}
