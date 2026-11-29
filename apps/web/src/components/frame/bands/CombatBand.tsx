"use client";

/**
 * Combat parts (#1291 M2.3). Two surfaces draw them:
 *
 * - `CombatRoundCard` — the turn log's read-only combat card: the round,
 *   the initiative strip (who is acting) and each enemy's HP, with the HP
 *   it lost or regained since the previous combat card. No buttons.
 * - `CombatBand` — the targeting row pinned above the parser input while
 *   combat is live. Target selection is controlled: the play surface owns
 *   `targetId` and forwards it with the next attack action.
 *
 * Both share `CombatInitiative` and `EnemySummary`, so the log card and
 * the targeting row read the same.
 */

import { Badge } from "@mythxengine/glyphkit";
import { PixelHealthBar } from "@mythxengine/glyphkit/motion";
import type { FrameCombat, FrameEnemy } from "@mythxengine/types";
import { FramePortrait } from "../InitialsAvatar";

const TIER_BADGE: Record<FrameEnemy["tier"], "secondary" | "info" | "warning" | "error"> = {
  minion: "secondary",
  standard: "info",
  elite: "warning",
  boss: "error",
};

/** The round and the initiative strip; `active` marks whose turn it is. */
export function CombatInitiative({ combat }: { combat: FrameCombat }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto" data-combat-initiative>
      <span className="mr-1 font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
        Round {combat.round}
      </span>
      {combat.initiative.map((s) => (
        <span
          key={s.id}
          data-active={s.active ? "true" : undefined}
          aria-current={s.active ? "true" : undefined}
          className={`whitespace-nowrap border-pixel px-1.5 py-0.5 font-pixel text-[8px] uppercase ${
            s.active
              ? "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
              : s.isEnemy
                ? "border-[var(--error)] text-[var(--error)]"
                : "border-[var(--foreground-muted)] text-[var(--foreground-muted)]"
          }`}
        >
          {s.name}
        </span>
      ))}
    </div>
  );
}

/** An enemy's portrait, name, tier, HP bar and conditions. */
export function EnemySummary({ enemy, hpDelta }: { enemy: FrameEnemy; hpDelta?: number }) {
  return (
    <>
      <FramePortrait url={enemy.portraitUrl} name={enemy.name} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate font-pixel text-[9px] uppercase text-[var(--foreground)]">
            {enemy.name}
          </span>
          <Badge variant={TIER_BADGE[enemy.tier]} className="!px-1 !py-0 !text-[8px]">
            {enemy.tier}
          </Badge>
        </div>
        <PixelHealthBar
          value={enemy.hp}
          max={enemy.maxHp}
          fillColor="var(--error)"
          className="mt-1 h-2 border border-black/50"
        />
        <div className="mt-1 flex items-center gap-2 text-[8px] text-[var(--foreground-muted)]">
          <span data-enemy-hp>
            {enemy.hp}/{enemy.maxHp} HP
          </span>
          {hpDelta !== undefined && hpDelta !== 0 && (
            <span
              data-hp-delta={hpDelta}
              className={hpDelta < 0 ? "text-[var(--error)]" : "text-[var(--success)]"}
            >
              {hpDelta > 0 ? `+${hpDelta}` : hpDelta}
            </span>
          )}
          {enemy.hp <= 0 && <span className="uppercase">down</span>}
        </div>
        {enemy.conditions.length > 0 && (
          <div className="mt-1 text-[8px] text-[var(--foreground-muted)]">
            {enemy.conditions.join(" · ")}
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The turn log's combat card: that turn's round, who is acting and each
 * enemy's HP, read-only. `hpChanges` is HP gained (+) or lost (−) per enemy
 * id since the previous combat card.
 */
export function CombatRoundCard({
  combat,
  hpChanges,
}: {
  combat: FrameCombat;
  hpChanges?: Readonly<Record<string, number>>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <CombatInitiative combat={combat} />
      <ul className="flex gap-2">
        {combat.enemies.map((e) => (
          <li
            key={e.id}
            data-enemy={e.id}
            className={`flex flex-1 items-center gap-2 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-2 ${
              e.hp <= 0 ? "opacity-40" : ""
            }`}
          >
            <EnemySummary enemy={e} hpDelta={hpChanges?.[e.id]} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The live targeting row: one button per enemy; a downed enemy can't be targeted. */
export function CombatBand({
  combat,
  targetId,
  onTarget,
  disabled = false,
}: {
  combat: FrameCombat;
  targetId?: string | null;
  onTarget?: (enemyId: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-2" data-combat-targets>
      {combat.enemies.map((e) => {
        const targeted = targetId === e.id;
        const down = e.hp <= 0;
        return (
          <button
            key={e.id}
            onClick={() => onTarget?.(e.id)}
            disabled={down || disabled}
            aria-pressed={targeted}
            className={`flex flex-1 items-center gap-2 border-pixel p-2 text-left transition-none ${
              targeted
                ? "border-[var(--error)] bg-[var(--surface-elevated)]"
                : "border-[var(--foreground-muted)] bg-[var(--surface)]"
            } ${down ? "opacity-40" : ""}`}
          >
            <EnemySummary enemy={e} />
            {targeted && <span className="font-pixel text-[10px] text-[var(--error)]">◎</span>}
          </button>
        );
      })}
    </div>
  );
}
