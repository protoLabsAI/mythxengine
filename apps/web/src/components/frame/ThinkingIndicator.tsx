/**
 * What the player sees while the GM resolves a turn.
 *
 * A turn that makes lookups can take tens of seconds, and none of that
 * working-out may reach the screen: it names the clocks, dispositions and
 * reveals the GM is weighing. The indicator is the only thing moving
 * during that stretch, so a single pulsing line read as dead air.
 *
 * It animates on its own clock and knows nothing about the turn — no step
 * count, no tool names, no timing that tracks the model — so it cannot
 * carry anything the player should not have.
 */

import * as React from "react";
import { useReducedMotion } from "@mythxengine/glyphkit/motion";

const PIPS = 3;
const STEP_MS = 220;

export function ThinkingIndicator({ label = "THE GM CONSIDERS YOUR MOVE" }: { label?: string }) {
  const reduced = useReducedMotion();
  const [lit, setLit] = React.useState(0);

  React.useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setLit((i) => (i + 1) % PIPS), STEP_MS);
    return () => clearInterval(id);
  }, [reduced]);

  const pips = Array.from({ length: PIPS }, (_, i) => (
    <span
      key={i}
      className={
        reduced || i === lit ? "text-[var(--accent)]" : "text-[var(--foreground-muted)] opacity-40"
      }
    >
      ◆
    </span>
  ));

  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-auto flex items-center gap-2 font-pixel text-[length:var(--typo-label)] tracking-widest text-[var(--accent)]"
    >
      <span className="flex gap-1" aria-hidden>
        {pips}
      </span>
      <span>{label}</span>
    </div>
  );
}
