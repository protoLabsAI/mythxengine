"use client";

/**
 * Party panel — top half of the frame surface's right column. Renders
 * CharacterSnapshots (the same shape the HUD sync uses): HP bar,
 * stress segments, conditions, trauma count. Scrolls internally; the
 * parent owns its height (50/50 split with WorldPanel).
 */

import { Badge, Frame } from "@mythxengine/glyphkit";
import { PixelHealthBar, PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import type { CharacterSnapshot } from "@mythxengine/types";
import { InitialsAvatar } from "./InitialsAvatar";

function MemberCard({ m }: { m: CharacterSnapshot }) {
  return (
    <div className="flex items-center gap-2 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-2">
      <InitialsAvatar name={m.name} size={32} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-pixel text-[9px] uppercase text-[var(--foreground)]">
            {m.name}
          </span>
          {m.trauma && m.trauma.length > 0 && (
            <Badge
              variant="error"
              className="!px-1 !py-0 !text-[8px]"
              title={m.trauma.map((t) => t.name).join(", ")}
            >
              {m.trauma.length}✖
            </Badge>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1">
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">HP</span>
          <PixelHealthBar
            value={m.hp}
            max={m.maxHp}
            fillColor="var(--success)"
            className="h-2 flex-1 border border-black/50"
          />
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
            {m.hp}/{m.maxHp}
          </span>
        </div>
        {m.stress && (
          <div className="mt-1 flex items-center gap-1 text-[var(--error)]">
            <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">ST</span>
            <PixelSegmentBar
              value={m.stress.current}
              max={m.stress.max}
              gap={2}
              className="[&>div]:!h-2 [&>div]:!w-2"
            />
          </div>
        )}
        {m.conditions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.conditions.map((c) => (
              <Badge key={c} variant="warning" className="!px-1 !py-0 !text-[8px]">
                {c}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PartyPanel({
  party,
  title = "Party",
  className,
}: {
  party: CharacterSnapshot[];
  title?: string;
  className?: string;
}) {
  return (
    <Frame variant="default" title={title} fillContent className={className}>
      <div className="flex h-full flex-col gap-2 overflow-y-auto">
        {party.length === 0 ? (
          <span className="text-[10px] italic text-[var(--foreground-muted)]">No party yet.</span>
        ) : (
          party.map((m) => <MemberCard key={m.id} m={m} />)
        )}
      </div>
    </Frame>
  );
}
