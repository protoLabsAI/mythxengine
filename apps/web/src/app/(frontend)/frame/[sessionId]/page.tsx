"use client";

/**
 * Frame-loop play page (flagged: NEXT_PUBLIC_FEATURE_FRAME_LOOP).
 *
 * GET /api/sessions/:id/frame on load (HUD frame), then each player
 * action POSTs /frame/turn and swaps in the returned frame whole.
 * While a turn resolves, the executor streams narration over the
 * existing /ws/game/:id event bus (session chat channel). A step's text
 * is only released once that step is known to be prose rather than the
 * GM's working-out, so the beat arrives close to the end of the turn;
 * until then the panel shows the thinking indicator. The beat types in
 * from the first streamed character and carries straight on into the
 * returned frame (FrameSurface's useProgressiveReveal), with no snap and
 * no retype. Scene bands (dialogue, shop, rest, combat targets) appear
 * once the reveal finishes — read, then choose — and a click on the
 * narration skips ahead. Dialogue responses and rest options submit
 * immediately — choosing IS the action. Combat targets ride along with
 * the parser text.
 *
 * Turn history: GET /frame/history on load hydrates prior turns; the
 * page keeps `viewIndex` (null = live). Viewing a past frame renders
 * it read-only with instant narration — bands are inert and the input
 * is replaced by a "VIEWING TURN N" banner. ◀/▶ (and arrow keys when
 * the input isn't focused) page through; ▶ at the end returns to live.
 *
 * Scene art: a frame whose art is still generating ships `pending`
 * (the CONJURING pulse). FRAME_IMAGE_READY swaps the art in and
 * FRAME_IMAGE_UNAVAILABLE collapses the viewport, patched by frame id
 * wherever the frame is held.
 */

import { SCENE_ART_PENDING_TIMEOUT_MS } from "@/lib/frame-art";
import React from "react";
import { useParams } from "next/navigation";
import type { GameFrame } from "@mythxengine/types";
import { PushOverlay, FrameSurface } from "@/components/frame";
import type { FrameTurnNav, ParserSubmission } from "@/components/frame";
import { EventBusProvider, useEventListener } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  isFrameNarrationDeltaPayload,
  isFrameImageReadyPayload,
  isFrameImageUnavailablePayload,
  isFrameTurnStartedPayload,
  isFrameTurnQueuedPayload,
} from "@/server/frames/stream-events";
import { flags } from "@/lib/flags";

export default function FramePlayPage() {
  const { sessionId } = useParams<{ sessionId: string }>();

  if (!flags.frameLoop) {
    return (
      <main className="flex h-screen items-center justify-center bg-[var(--background)] font-pixel text-[11px] text-[var(--foreground-muted)]">
        FRAME LOOP IS NOT ENABLED — set NEXT_PUBLIC_FEATURE_FRAME_LOOP=true
      </main>
    );
  }
  if (!sessionId) return null;

  return (
    <EventBusProvider key={sessionId} sessionId={sessionId}>
      <FramePlayView sessionId={sessionId} />
    </EventBusProvider>
  );
}

function mergeFrames(older: GameFrame[], newer: GameFrame[]): GameFrame[] {
  return [...new Map([...older, ...newer].map((f) => [f.id, f])).values()]
    .sort((a, b) => a.turn - b.turn)
    .slice(-100);
}

/**
 * Settle a frame's image slot with the scene-art outcome received for it,
 * if any. Art always lands: a reload reads a still-generating frame back
 * as `none`, and the art is still worth showing when it arrives. `none`
 * only settles a slot that is waiting — it must never blank art.
 */
function settleArt(frame: GameFrame, outcomes: ReadonlyMap<string, GameFrame["image"]>): GameFrame {
  const image = outcomes.get(frame.id);
  if (!image) return frame;
  if (image.status === "none" && frame.image.status !== "pending") return frame;
  return { ...frame, image };
}

/** The scene-art outcome an image event carries; null for any other event. */
function artOutcomeOf(event: BusEvent): { frameId: string; image: GameFrame["image"] } | null {
  if (event.type === FrameStreamEventTypes.IMAGE_READY && isFrameImageReadyPayload(event.payload)) {
    const { frameId, url, caption } = event.payload;
    return { frameId, image: { url, status: "ready", ...(caption ? { caption } : {}) } };
  }
  if (
    event.type === FrameStreamEventTypes.IMAGE_UNAVAILABLE &&
    isFrameImageUnavailablePayload(event.payload)
  ) {
    // Terminal: no art is coming. The viewport collapses rather than
    // pulsing CONJURING for art that will never land.
    return { frameId: event.payload.frameId, image: { url: null, status: "none" } };
  }
  return null;
}

function FramePlayView({ sessionId }: { sessionId: string }) {
  const [frame, setFrame] = React.useState<GameFrame | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [queuePosition, setQueuePosition] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [choiceId, setChoiceId] = React.useState<string | null>(null);

  // Turn history: played frames oldest→newest (server-capped at 100).
  // `viewIndex` indexes into `pastFrames` below; null = live frame.
  const [history, setHistory] = React.useState<GameFrame[]>([]);
  const [viewIndex, setViewIndex] = React.useState<number | null>(null);

  // Live narration streamed from the in-flight turn. `streamingText`
  // mirrors `streamedRef` for rendering; the ref keeps the accumulator
  // stable inside the event handler. `instantNarration` shows a frame's
  // prose at once: used when paging history, after a push (the prose is
  // unchanged) and on returning to live — never for a freshly played
  // turn, whose beat always types in.
  const [streamingText, setStreamingText] = React.useState("");
  const [instantNarration, setInstantNarration] = React.useState(false);
  // Echo of the submitted action, shown dim in the terminal panel until
  // the next frame swaps in (or the turn errors).
  const [pendingPlayerLine, setPendingPlayerLine] = React.useState<string | null>(null);
  const streamedRef = React.useRef("");
  const turnTokenRef = React.useRef<string | null>(null);
  const busyRef = React.useRef(false);
  const lifetimeRef = React.useRef<AbortController | null>(null);
  // Shared synchronous admission: React state alone cannot exclude two events
  // dispatched before a render, or a turn racing an outcome push.
  const requestRef = React.useRef<AbortController | null>(null);
  const requestIdRef = React.useRef<string | null>(null);
  const pushDecisionRef = React.useRef(false);
  // Scene-art outcomes by frame id. An outcome can reach the page before
  // the frame it belongs to: generation starts once the frame is stored,
  // and with no usable image provider it settles in milliseconds — often
  // ahead of the POST response carrying that frame. Every frame the page
  // takes in passes through `settleArt`, so an early outcome still lands.
  const artOutcomesRef = React.useRef(new Map<string, GameFrame["image"]>());
  const artDeadlinesRef = React.useRef(new Map<string, number>());

  // Storage failures or a missed WebSocket event must not pulse forever.
  // Retain each frame's original deadline across pushes and history updates.
  React.useEffect(() => {
    const deadlines = artDeadlinesRef.current;
    const frames = new Map(history.map((f) => [f.id, f]));
    if (frame) frames.set(frame.id, frame);
    for (const id of deadlines.keys()) {
      if (frames.get(id)?.image.status !== "pending") deadlines.delete(id);
    }
    for (const f of frames.values()) {
      if (f.image.status === "pending" && !deadlines.has(f.id)) {
        deadlines.set(f.id, Date.now() + SCENE_ART_PENDING_TIMEOUT_MS);
      }
    }
    if (!deadlines.size) return;
    const timer = setTimeout(
      () => {
        const outcomes = artOutcomesRef.current;
        for (const [id, deadline] of deadlines) {
          if (deadline <= Date.now()) {
            if (outcomes.get(id)?.status !== "ready")
              outcomes.set(id, { url: null, status: "none" });
            deadlines.delete(id);
          }
        }
        setFrame((f) => (f ? settleArt(f, outcomes) : f));
        setHistory((frames) => frames.map((f) => settleArt(f, outcomes)));
      },
      Math.max(0, Math.min(...deadlines.values()) - Date.now())
    );
    return () => clearTimeout(timer);
  }, [frame, history]);

  React.useEffect(() => {
    if (!sessionId) return;
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    fetch(`/api/sessions/${sessionId}/frame`, { signal: lifetime.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json()).error ?? `HTTP ${r.status}`);
        return r.json();
      })
      .then((d: { frame: GameFrame }) => {
        if (!lifetime.signal.aborted) setFrame(settleArt(d.frame, artOutcomesRef.current));
      })
      .catch((e) => {
        if (!lifetime.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    // Hydrate prior turns — best-effort: nav simply starts empty if it fails.
    fetch(`/api/sessions/${sessionId}/frame/history`, { signal: lifetime.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ frames: GameFrame[] }>;
      })
      .then((d) => {
        // A slow initial read must not replace turns played since it started.
        if (lifetime.signal.aborted) return;
        const frames = d.frames.map((f) => settleArt(f, artOutcomesRef.current));
        setHistory((h) => mergeFrames(frames, h));
      })
      .catch((e) => {
        if (!lifetime.signal.aborted) console.warn("[frame] history fetch failed:", e);
      });
    return () => {
      lifetime.abort();
      requestRef.current?.abort();
    };
  }, [sessionId]);

  // Frame stream events ride the session chat channel — the same WS
  // transport (/ws/game/:id) the chat and game views already use.
  const onStreamEvent = React.useCallback((event: BusEvent) => {
    if (event.type === FrameStreamEventTypes.TURN_QUEUED) {
      if (!isFrameTurnQueuedPayload(event.payload)) return;
      if (event.payload.requestId !== requestIdRef.current) return;
      setQueuePosition(event.payload.position);
      return;
    }
    if (event.type === FrameStreamEventTypes.TURN_STARTED) {
      // Only track turns this page initiated (another tab's turn would
      // otherwise strand streamed text with no POST completion to clear it).
      if (!busyRef.current || !isFrameTurnStartedPayload(event.payload)) return;
      turnTokenRef.current = event.payload.turnToken;
      streamedRef.current = "";
      setStreamingText("");
      setQueuePosition(null);
      return;
    }
    if (event.type === FrameStreamEventTypes.NARRATION_DELTA) {
      if (!isFrameNarrationDeltaPayload(event.payload)) return;
      if (event.payload.turnToken !== turnTokenRef.current) return;
      // Append-only — the executor never rewinds streamed prose.
      streamedRef.current += event.payload.delta;
      setStreamingText(streamedRef.current);
    }
    const art = artOutcomeOf(event);
    if (art) {
      // Art can land long after its turn — the player may have taken
      // another turn or paged back into history — or before its frame
      // has arrived at all. Remember the outcome, and patch by frame id
      // everywhere the frame is held; never assume it is the live frame.
      const outcomes = artOutcomesRef.current;
      outcomes.set(art.frameId, art.image);
      const patch = (f: GameFrame) => (f.id === art.frameId ? settleArt(f, outcomes) : f);
      setFrame((f) => (f ? patch(f) : f));
      setHistory((hs) => hs.map(patch));
      return;
    }
    // FRAME_TURN_FINISHED needs no handling — the POST response is the
    // authoritative end of the turn and swaps in the full frame.
  }, []);
  useEventListener(frameChatChannel(sessionId), onStreamEvent);

  const submitTurn = React.useCallback(
    async (text: string, opts?: { echo?: boolean }) => {
      const lifetime = lifetimeRef.current;
      if (
        !frame ||
        !lifetime ||
        lifetime.signal.aborted ||
        requestRef.current ||
        pushDecisionRef.current
      )
        return false;
      const request = new AbortController();
      const requestId = crypto.randomUUID();
      requestRef.current = request;
      requestIdRef.current = requestId;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      // Echo what the player actually typed/chose; synthetic prompts
      // (the auto-run opening turn) pass echo: false.
      setPendingPlayerLine(opts?.echo === false ? null : text);
      try {
        const r = await fetch(`/api/sessions/${sessionId}/frame/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId, text, expectedTurn: frame?.turn ?? 0 }),
          signal: request.signal,
        });
        const d = (await r.json()) as { frame?: GameFrame; error?: string };
        if (lifetime.signal.aborted || request.signal.aborted) return false;
        if (!r.ok || !d.frame) throw new Error(d.error ?? `HTTP ${r.status}`);
        const next = settleArt(d.frame, artOutcomesRef.current);
        // Never instant for a played turn. The executor only releases a
        // beat once it is known to be prose, which is moments before this
        // frame lands — so "it streamed" no longer means "the player read
        // it". FrameSurface's reveal carries on from wherever the stream
        // had got to rather than snapping the rest in as a block.
        setInstantNarration(false);
        setFrame(next);
        // Mirror the executor's history append (cap 100) and snap back
        // to live — a new beat always lands on the present. `frame` is the
        // copy from before the POST; art may have settled it since.
        setHistory((h) => mergeFrames(h, [settleArt(frame, artOutcomesRef.current), next]));
        setViewIndex(null);
        setTargetEnemyId(null);
        setChoiceId(null);
        return true;
      } catch (e) {
        if (!lifetime.signal.aborted && !request.signal.aborted)
          setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        if (requestRef.current === request) requestRef.current = null;
        if (requestIdRef.current === requestId) requestIdRef.current = null;
        busyRef.current = false;
        // Cleared on swap AND on error — the echo only lives while its
        // turn is in flight.
        if (!lifetime.signal.aborted) {
          setPendingPlayerLine(null);
          turnTokenRef.current = null;
          streamedRef.current = "";
          setStreamingText("");
          setQueuePosition(null);
          setBusy(false);
        }
      }
    },
    [sessionId, frame]
  );

  // Auto-run the opening turn: a fresh session projects turn 0 with no
  // narration — the GM should frame the opening scene unprompted.
  const introStartedRef = React.useRef(false);
  React.useEffect(() => {
    if (!frame || introStartedRef.current) return;
    if (frame.turn === 0 && frame.narration === "") {
      introStartedRef.current = true;
      void submitTurn(
        "Begin the session. Frame the opening scene: where the party is, what is happening around them, and end on a concrete hook they can act on.",
        { echo: false }
      );
    }
  }, [frame, submitTurn]);

  const onSubmit = React.useCallback(
    (s: ParserSubmission) => {
      const target = targetEnemyId && frame?.combat?.enemies.find((e) => e.id === targetEnemyId);
      const item = frame?.sceneType === "shop" && frame.shop?.items.find((i) => i.id === choiceId);
      const text = target
        ? `${s.text} (target: ${target.name} [${target.id}])`
        : item
          ? `${s.text} (item: ${item.name} [${item.id}])`
          : s.text;
      return submitTurn(text);
    },
    [submitTurn, targetEnemyId, choiceId, frame]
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

  // ── Push interrupt ──────────────────────────────────────────────────
  // The live frame's resolution may carry a push offer. Accepting just
  // dismisses for this frame id; pushing POSTs the deterministic
  // /frame/push endpoint and swaps in the upgraded frame (no LLM, no
  // new narration — instantNarration keeps the prose from retyping).
  const [pushBusy, setPushBusy] = React.useState(false);
  const [pushDismissedFor, setPushDismissedFor] = React.useState<string | null>(null);

  const pushActor =
    frame?.resolution?.pushAvailable && frame.resolution.actorId
      ? frame.party.find((m) => m.id === frame.resolution?.actorId)
      : undefined;
  const showPushOverlay = Boolean(
    frame &&
    !busy &&
    pushActor &&
    frame.resolution &&
    !frame.resolution.pushed &&
    typeof frame.resolution.roll.margin === "number" &&
    pushDismissedFor !== frame.id
  );
  pushDecisionRef.current = showPushOverlay;

  const onPush = React.useCallback(async () => {
    const lifetime = lifetimeRef.current;
    if (!frame || !lifetime || lifetime.signal.aborted || requestRef.current) return;
    const request = new AbortController();
    requestRef.current = request;
    setPushBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/sessions/${sessionId}/frame/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frameId: frame.id }),
        signal: request.signal,
      });
      const d = (await r.json()) as { frame?: GameFrame; error?: string };
      if (lifetime.signal.aborted || request.signal.aborted) return;
      if (!r.ok || !d.frame) throw new Error(d.error ?? `HTTP ${r.status}`);
      // Push changes resolution, not a settled local art slot. A restart may
      // make the server return none while this page still has the ready image.
      const incoming =
        d.frame.id === frame.id &&
        d.frame.image.status !== "ready" &&
        frame.image.status !== "pending"
          ? { ...d.frame, image: frame.image }
          : d.frame;
      const next = settleArt(incoming, artOutcomesRef.current);
      setInstantNarration(true);
      setFrame(next);
      setHistory((h) => h.map((f) => (f.id === next.id ? next : f)));
    } catch (e) {
      if (!lifetime.signal.aborted && !request.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e));
        // Don't re-offer a push that failed server-side validation.
        setPushDismissedFor(frame.id);
      }
    } finally {
      if (requestRef.current === request) requestRef.current = null;
      if (!lifetime.signal.aborted) setPushBusy(false);
    }
  }, [sessionId, frame]);

  const onAcceptOutcome = React.useCallback(() => {
    if (frame) setPushDismissedFor(frame.id);
  }, [frame]);

  // ── Turn-history navigation ─────────────────────────────────────────
  // Past frames are strictly older than the live one (the live frame is
  // ALSO the last history entry once a turn has played — filtering by
  // turn number keeps it out of the back-pageable list).
  const liveTurn = frame?.turn ?? 0;
  const pastFrames = React.useMemo(
    () => history.filter((f) => f.turn < liveTurn),
    [history, liveTurn]
  );
  const viewingPast = viewIndex !== null && viewIndex >= 0 && viewIndex < pastFrames.length;
  const viewedFrame = viewingPast ? pastFrames[viewIndex] : frame;

  const goPrev = React.useCallback(() => {
    if (pastFrames.length === 0) return;
    if (viewIndex === null) setViewIndex(pastFrames.length - 1);
    else setViewIndex(Math.max(0, viewIndex - 1));
  }, [pastFrames.length, viewIndex]);

  const goNext = React.useCallback(() => {
    if (viewIndex === null) return;
    if (viewIndex + 1 >= pastFrames.length) {
      // Stepping past the newest past frame returns to live. The live
      // prose was already read — don't retype it on return.
      setViewIndex(null);
      setInstantNarration(true);
    } else {
      setViewIndex(viewIndex + 1);
    }
  }, [pastFrames.length, viewIndex]);

  const turnNav: FrameTurnNav | undefined =
    viewedFrame && pastFrames.length > 0
      ? {
          current: viewedFrame.turn,
          total: liveTurn,
          canPrev: viewingPast ? viewIndex > 0 : true,
          canNext: viewingPast,
          onPrev: goPrev,
          onNext: goNext,
        }
      : undefined;

  return (
    <main className="flex h-screen w-screen items-center justify-center bg-black">
      <div className="flex h-[768px] w-[1024px] max-h-screen max-w-screen flex-col">
        {error && frame && (
          <div
            role="alert"
            className="mx-2 mt-2 flex-shrink-0 break-words border-pixel border-[var(--error)] bg-black px-3 py-1 font-pixel text-[9px] text-[var(--error)] [overflow-wrap:anywhere]"
          >
            {error}
          </div>
        )}
        <div className="relative min-h-0 flex-1">
          {viewedFrame ? (
            <div className="h-full" inert={showPushOverlay && !viewingPast}>
              <FrameSurface
                frame={viewedFrame}
                busy={viewingPast ? false : busy}
                busyLabel={
                  !viewingPast && queuePosition
                    ? `WAITING FOR TURN — POSITION ${queuePosition}`
                    : undefined
                }
                controlsDisabled={pushBusy || showPushOverlay}
                streamingText={!viewingPast && busy ? streamingText : undefined}
                pendingPlayerLine={!viewingPast && busy ? pendingPlayerLine : null}
                instantNarration={viewingPast ? true : instantNarration}
                readOnly={viewingPast}
                turnNav={turnNav}
                targetEnemyId={viewingPast ? null : targetEnemyId}
                selectedChoiceId={viewingPast ? null : choiceId}
                onTargetEnemy={setTargetEnemyId}
                onSelectDialogueResponse={onDialogueResponse}
                onSelectShopItem={setChoiceId}
                onSelectRestOption={onRestOption}
                onSubmit={onSubmit}
              />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-4 text-center font-pixel text-[10px] tracking-widest text-[var(--accent)]">
              <span className="max-w-full break-words [overflow-wrap:anywhere]">
                {error ? `ERROR: ${error}` : "◆ LOADING FRAME ◆"}
              </span>
            </div>
          )}
          {showPushOverlay && !viewingPast && frame?.resolution && pushActor && (
            <PushOverlay
              resolution={frame.resolution}
              actor={pushActor}
              onPush={() => void onPush()}
              onAccept={onAcceptOutcome}
              busy={pushBusy}
            />
          )}
        </div>
      </div>
    </main>
  );
}
