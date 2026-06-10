"use client";

/**
 * Frame-loop play page (flagged: NEXT_PUBLIC_FEATURE_FRAME_LOOP).
 *
 * GET /api/sessions/:id/frame on load (HUD frame), then each player
 * action POSTs /frame/turn and swaps in the returned frame whole.
 * Dialogue responses and rest options submit immediately — choosing
 * IS the action. Combat targets ride along with the parser text.
 */

import React from "react";
import { useParams } from "next/navigation";
import type { GameFrame } from "@mythxengine/types";
import { TerminalFrame } from "@/components/frame";
import type { ParserSubmission } from "@/components/frame";
import { flags } from "@/lib/flags";

export default function FramePlayPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [frame, setFrame] = React.useState<GameFrame | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [choiceId, setChoiceId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!sessionId) return;
    fetch(`/api/sessions/${sessionId}/frame`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json()).error ?? `HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => setFrame(d.frame))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [sessionId]);

  const submitTurn = React.useCallback(
    async (text: string) => {
      if (!sessionId || busy) return;
      setBusy(true);
      setError(null);
      try {
        const r = await fetch(`/api/sessions/${sessionId}/frame/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
        setFrame(d.frame);
        setTargetEnemyId(null);
        setChoiceId(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [sessionId, busy]
  );

  // Auto-run the opening turn: a fresh session projects turn 0 with no
  // narration — the GM should frame the opening scene unprompted.
  const introStartedRef = React.useRef(false);
  React.useEffect(() => {
    if (!frame || introStartedRef.current) return;
    if (frame.turn === 0 && frame.narration === "") {
      introStartedRef.current = true;
      void submitTurn(
        "Begin the session. Frame the opening scene: where the party is, what is happening around them, and end on a concrete hook they can act on."
      );
    }
  }, [frame, submitTurn]);

  const onSubmit = React.useCallback(
    (s: ParserSubmission) => {
      const target = targetEnemyId && frame?.combat?.enemies.find((e) => e.id === targetEnemyId);
      void submitTurn(target ? `${s.text} (target: ${target.name} [${target.id}])` : s.text);
    },
    [submitTurn, targetEnemyId, frame]
  );

  const onDialogueResponse = React.useCallback(
    (id: string) => {
      setChoiceId(id);
      const r = frame?.dialogue?.responses.find((x) => x.id === id);
      if (r) void submitTurn(r.text);
    },
    [frame, submitTurn]
  );

  const onRestOption = React.useCallback(
    (id: string) => {
      setChoiceId(id);
      const o = frame?.rest?.options.find((x) => x.id === id);
      if (o) void submitTurn(o.label);
    },
    [frame, submitTurn]
  );

  if (!flags.frameLoop) {
    return (
      <main className="flex h-screen items-center justify-center bg-[var(--background)] font-pixel text-[11px] text-[var(--foreground-muted)]">
        FRAME LOOP IS NOT ENABLED — set NEXT_PUBLIC_FEATURE_FRAME_LOOP=true
      </main>
    );
  }

  return (
    <main className="flex h-screen w-screen items-center justify-center bg-black">
      <div className="h-[768px] w-[1024px] max-h-screen max-w-screen">
        {frame ? (
          <TerminalFrame
            frame={frame}
            busy={busy}
            targetEnemyId={targetEnemyId}
            selectedChoiceId={choiceId}
            onTargetEnemy={setTargetEnemyId}
            onSelectDialogueResponse={onDialogueResponse}
            onSelectShopItem={setChoiceId}
            onSelectRestOption={onRestOption}
            onSubmit={onSubmit}
          />
        ) : (
          <div className="flex h-full items-center justify-center font-pixel text-[10px] tracking-widest text-[var(--accent)]">
            {error ? `ERROR: ${error}` : "◆ LOADING FRAME ◆"}
          </div>
        )}
        {error && frame && (
          <div className="absolute bottom-2 left-2 border-pixel border-[var(--error)] bg-black/80 px-3 py-1 font-pixel text-[9px] text-[var(--error)]">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}
