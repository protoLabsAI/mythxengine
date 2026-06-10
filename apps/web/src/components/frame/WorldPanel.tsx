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
        <div className="text-[10px] leading-snug text-[var(--foreground-muted)]">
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
          clocks.map((c) => (
            <div key={c.id} className="flex flex-col gap-1" title={c.doom}>
              <div className="flex items-baseline justify-between">
                <span className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                  {c.name}
                  {c.paused ? " ⏸" : ""}
                </span>
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {c.filled}/{c.segments}
                </span>
              </div>
              <PixelSegmentBar
                value={c.filled}
                max={c.segments}
                gap={2}
                className="text-[var(--error)] [&>div]:!h-2.5 [&>div]:!w-2.5"
              />
            </div>
          ))
        )}
      </div>
    </Frame>
  );
}
