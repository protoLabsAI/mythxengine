"use client";

/**
 * GamePageView — Page-based scene view for solo sessions.
 *
 * Replaces the chat-centric SoloView with a page-per-act layout:
 * - Fetches all closed acts on mount, renders each as a ScenePage (history)
 * - Active (live) act receives streaming messages and renders as the live page
 * - New page opens when frame_scene fires (new act detected via message scan)
 * - History pages have content-visibility:auto for performance
 * - Jump to Live button appears via IntersectionObserver when user scrolls into history
 * - Smooth scroll to top of new page on scene transition
 *
 * Scene metadata extraction:
 *   frame_scene output → layout / location (title) / atmosphere (narrative)
 *   showSceneImage args → image URL
 *   showPortrait args   → portrait URL + NPC name (for DialogueLayout)
 */

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import type { UIMessage } from "ai";
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { cn } from "@/lib/utils";
import { ScenePage } from "@/components/scene/ScenePage";
import type { SceneLayoutType } from "@/components/scene/ScenePage";
import { GameChatMessages } from "@/components/chat";
import { SceneTransition } from "@/components/scene/SceneTransition";
import type { ActFull } from "@/types/acts";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type {
  BusEvent,
  PageTransitionPayload,
  TransitionAnimationType,
} from "@/server/eventBus/types";
import { Channels, EventTypes } from "@/server/eventBus/types";

// ─── Props ────────────────────────────────────────────────────────────────────

export interface GamePageViewProps {
  /** Session ID */
  sessionId: string;
  /** Live streaming messages for the current (active) act */
  messages: UIMessage[];
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Add tool output for interactive tool calls */
  addToolOutput?: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** Read-only mode (joiner) */
  readOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

// ─── Scene Metadata ───────────────────────────────────────────────────────────

interface SceneMetadata {
  layout: SceneLayoutType;
  title?: string;
  narrative?: string;
  image?: string;
  portrait?: string;
  npcName?: string;
}

type ToolArgs = Record<string, unknown>;

/**
 * Extract scene metadata from a list of UIMessages.
 * Scans for frame_scene, showSceneImage, and showPortrait tool calls.
 * Returns the most recently set value for each field.
 */
function extractSceneMetadata(messages: UIMessage[]): SceneMetadata {
  let layout: SceneLayoutType = "exploration";
  let title: string | undefined;
  let narrative: string | undefined;
  let image: string | undefined;
  let portrait: string | undefined;
  let npcName: string | undefined;

  for (const message of messages) {
    if (message.role !== "assistant") continue;

    for (const part of message.parts) {
      if (!isToolUIPart(part)) continue;

      const toolName = getToolName(part);
      const dynamicPart = part as DynamicToolUIPart;
      const args = (dynamicPart.input ?? {}) as ToolArgs;

      // Accept both completed and still-calling tool parts for streaming UX.
      // For completed tools, also check the output.
      const output =
        dynamicPart.state === "output-available"
          ? ((dynamicPart.output ?? {}) as Record<string, unknown>)
          : {};

      switch (toolName) {
        case "frame_scene": {
          // Input: layout, locationName
          // Output: { framing: { location, atmosphere }, description: { opening }, layout }
          const outputLayout =
            (output.layout as SceneLayoutType | undefined) ??
            (args.layout as SceneLayoutType | undefined);
          if (outputLayout) layout = outputLayout;

          const framing = output.framing as Record<string, unknown> | undefined;
          const descOutput = output.description as Record<string, unknown> | undefined;

          if (framing) {
            if (typeof framing.location === "string") title = framing.location;
            if (typeof framing.atmosphere === "string") narrative = framing.atmosphere;
          }
          if (descOutput) {
            if (typeof descOutput.opening === "string") narrative = descOutput.opening;
          }
          // Fall back to input locationName if output has no location
          if (!title && typeof args.locationName === "string") {
            title = args.locationName;
          }
          // Auto-generated image from frame_scene
          if (typeof output.imageUrl === "string") {
            image = output.imageUrl;
          }
          break;
        }

        case "showSceneImage": {
          // Input: { imageUrl, caption, entityName }
          if (typeof args.imageUrl === "string") image = args.imageUrl;
          if (!title) {
            if (typeof args.entityName === "string") title = args.entityName;
            else if (typeof args.caption === "string") title = args.caption;
          }
          break;
        }

        case "showPortrait": {
          // Input: { imageUrl, entityName, caption }
          if (typeof args.imageUrl === "string") portrait = args.imageUrl;
          if (typeof args.entityName === "string") npcName = args.entityName;
          break;
        }
      }
    }
  }

  // Promote layout to dialogue when we have a portrait but no explicit layout change
  if (portrait && !image && layout === "exploration") {
    layout = "dialogue";
  }

  return { layout, title, narrative, image, portrait, npcName };
}

/**
 * Collect all narrative text from assistant messages.
 * Used to build the narrative prop for history pages.
 */
function collectNarrativeText(messages: UIMessage[]): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (part.type === "text" && typeof (part as { text?: string }).text === "string") {
        const text = (part as { text: string }).text.trim();
        if (text) parts.push(text);
      }
    }
  }
  return parts.join("\n\n");
}

// ─── History Page ─────────────────────────────────────────────────────────────

interface HistoryPageProps {
  act: ActFull;
}

/**
 * Renders a completed act as a read-only ScenePage.
 * Uses content-visibility:auto for paint performance of off-screen pages.
 */
function HistoryPage({ act }: HistoryPageProps) {
  const meta = useMemo(() => extractSceneMetadata(act.messages), [act.messages]);
  const narrative = useMemo(() => {
    // Prefer frame_scene atmosphere/opening, fall back to raw narrative text
    return meta.narrative ?? collectNarrativeText(act.messages);
  }, [meta.narrative, act.messages]);

  return (
    <div
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "0px 500px",
      }}
      data-act={act.actNumber}
      aria-label={`Scene ${act.actNumber}${act.title ? `: ${act.title}` : ""}`}
    >
      <ScenePage
        layout={meta.layout}
        image={meta.image}
        title={meta.title ?? act.title}
        narrative={narrative}
        portrait={meta.portrait}
        npcName={meta.npcName}
        isReadOnly
        isStreaming={false}
      />
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * GamePageView — page-based scene renderer.
 *
 * Fetches all acts on mount. Each closed act is rendered as a read-only
 * HistoryPage. The active (live) act is the last page and receives live
 * streaming messages.
 *
 * Jump to Live button appears when the live page scrolls out of view
 * (tracked via IntersectionObserver on the live page sentinel).
 */
export function GamePageView({
  sessionId,
  messages,
  isStreaming = false,
  addToolOutput,
  readOnly,
  className,
}: GamePageViewProps) {
  // ── Act history state ────────────────────────────────────────────────────
  const [historyActs, setHistoryActs] = useState<ActFull[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  // ── Page transition animation state ──────────────────────────────────────
  // Holds the CSS class to apply to the live-page wrapper. Cleared after the
  // animation completes so it can fire again on the next PAGE_TRANSITION event.
  const [transitionClass, setTransitionClass] = useState<string | null>(null);
  // Tracks the TransitionAnimationType from the last PAGE_TRANSITION event so
  // SceneTransition can play the correct animation.
  const [transitionType, setTransitionType] = useState<TransitionAnimationType>("fade");
  // Incremented each time a PAGE_TRANSITION fires so SceneTransition re-mounts.
  const [sceneKey, setSceneKey] = useState(0);

  // ── IntersectionObserver state ───────────────────────────────────────────
  const [showJumpToLive, setShowJumpToLive] = useState(false);

  // ── Refs ─────────────────────────────────────────────────────────────────
  const livePageRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  // Track the act count so we can detect new acts and scroll
  const prevActCountRef = useRef(0);

  // ── Event bus ────────────────────────────────────────────────────────────
  const { subscribe } = useEventBusContext();

  // ── Fetch history acts on mount ──────────────────────────────────────────
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // ── PAGE_TRANSITION event listener ────────────────────────────────────────
  // Maps transitionType → CSS class, applies it to the live-page wrapper,
  // then removes it after the animation so it can fire again next scene change.
  useEffect(() => {
    const sceneChannel = Channels.scene(sessionId);
    const unsub = subscribe(sceneChannel, (event: BusEvent<unknown>) => {
      if (event.type !== EventTypes.PAGE_TRANSITION) return;
      const payload = event.payload as PageTransitionPayload;
      const cssClass = `page-transition-${payload.transitionType}`;
      setTransitionClass(cssClass);
      setTransitionType(payload.transitionType);
      // Bump sceneKey so SceneTransition remounts and replays the animation
      setSceneKey((k: number) => k + 1);

      // Scroll to live page so the animation is visible
      requestAnimationFrame(() => {
        livePageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      // Remove the class after the longest possible animation duration (400ms)
      // so subsequent PAGE_TRANSITION events can re-apply it
      const timer = setTimeout(() => {
        if (mountedRef.current) setTransitionClass(null);
      }, 400);

      return () => clearTimeout(timer);
    });
    return unsub;
  }, [sessionId, subscribe]);

  useEffect(() => {
    if (!sessionId) {
      setHistoryLoading(false);
      return;
    }

    const loadHistory = async () => {
      setHistoryLoading(true);
      try {
        // Fetch act summaries first
        const summariesRes = await fetch(`/api/sessions/${sessionId}/acts`);
        if (!summariesRes.ok || !mountedRef.current) return;

        const summariesData = (await summariesRes.json()) as {
          acts: Array<{ actNumber: number; status: string }>;
        };
        const summaries = summariesData.acts ?? [];

        // Load full acts for all CLOSED acts (excluding the active one)
        const closedSummaries = summaries.filter((a) => a.status === "closed");

        const actPromises = closedSummaries.map(async (summary) => {
          const actRes = await fetch(`/api/sessions/${sessionId}/acts/${summary.actNumber}`);
          if (!actRes.ok) return null;
          const actData = (await actRes.json()) as { act: ActFull | null };
          return actData.act;
        });

        const acts = (await Promise.all(actPromises)).filter((a): a is ActFull => a !== null);

        // Sort by act number ascending
        acts.sort((a, b) => a.actNumber - b.actNumber);

        if (mountedRef.current) {
          setHistoryActs(acts);
          prevActCountRef.current = acts.length;
        }
      } catch (err) {
        console.error("[GamePageView] Failed to load act history:", err);
      } finally {
        if (mountedRef.current) setHistoryLoading(false);
      }
    };

    loadHistory();
  }, [sessionId]);

  // ── Detect new acts from live messages (frame_scene → act closed) ─────────
  // When the active chat hook closes an act and trims messages, the history
  // must refresh. We watch for frame_scene in the completed messages to know
  // a new act boundary happened. The simplest signal: poll /acts when messages
  // drops to a small count (indicating the hook trimmed the messages after close).
  const prevMessageCountRef = useRef(messages.length);
  useEffect(() => {
    const prev = prevMessageCountRef.current;
    const curr = messages.length;
    prevMessageCountRef.current = curr;

    // If messages shrank significantly, an act was closed and messages were trimmed.
    // Re-fetch history to pick up the new closed act.
    if (prev > 2 && curr < prev - 1) {
      const refresh = async () => {
        try {
          const summariesRes = await fetch(`/api/sessions/${sessionId}/acts`);
          if (!summariesRes.ok || !mountedRef.current) return;

          const summariesData = (await summariesRes.json()) as {
            acts: Array<{ actNumber: number; status: string }>;
          };
          const summaries = summariesData.acts ?? [];
          const closedSummaries = summaries.filter((a) => a.status === "closed");

          // Only fetch acts we don't already have
          const existingNumbers = new Set(historyActs.map((a) => a.actNumber));
          const newSummaries = closedSummaries.filter((s) => !existingNumbers.has(s.actNumber));

          if (newSummaries.length === 0) return;

          const actPromises = newSummaries.map(async (summary) => {
            const actRes = await fetch(`/api/sessions/${sessionId}/acts/${summary.actNumber}`);
            if (!actRes.ok) return null;
            const actData = (await actRes.json()) as { act: ActFull | null };
            return actData.act;
          });

          const newActs = (await Promise.all(actPromises)).filter((a): a is ActFull => a !== null);

          if (newActs.length > 0 && mountedRef.current) {
            setHistoryActs((prev) => {
              const combined = [...prev, ...newActs];
              combined.sort((a, b) => a.actNumber - b.actNumber);
              return combined;
            });

            // Scroll to the live page (new scene opened)
            requestAnimationFrame(() => {
              livePageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }
        } catch (err) {
          console.error("[GamePageView] Failed to refresh act history:", err);
        }
      };
      refresh();
    }
  }, [messages.length, sessionId, historyActs]);

  // ── IntersectionObserver: Jump to Live button ─────────────────────────────
  useEffect(() => {
    const liveEl = livePageRef.current;
    if (!liveEl) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        // Show button when live page is NOT intersecting (user scrolled away)
        setShowJumpToLive(!entry.isIntersecting);
      },
      {
        root: containerRef.current ?? null,
        threshold: 0.1,
      }
    );

    observer.observe(liveEl);
    return () => observer.disconnect();
  }, [historyLoading]); // Re-attach after history loads and layout stabilises

  // ── Scroll to live page handler ───────────────────────────────────────────
  const scrollToLive = useCallback(() => {
    livePageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // ── Extract metadata for live page ───────────────────────────────────────
  const liveMeta = useMemo(() => extractSceneMetadata(messages), [messages]);
  const liveNarrative = useMemo(() => {
    return liveMeta.narrative ?? collectNarrativeText(messages);
  }, [liveMeta.narrative, messages]);

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div ref={containerRef} className={cn("relative h-full overflow-y-auto", className)}>
      {/* History pages */}
      {!historyLoading && historyActs.map((act) => <HistoryPage key={act.actNumber} act={act} />)}

      {/* Live page — receives streaming messages, animated via SceneTransition */}
      <div ref={livePageRef} data-live-page className={transitionClass ?? undefined}>
        <SceneTransition sceneKey={sceneKey} transitionType={transitionType}>
          <ScenePage
            layout={liveMeta.layout}
            image={liveMeta.image}
            title={liveMeta.title}
            narrative={liveNarrative}
            portrait={liveMeta.portrait}
            npcName={liveMeta.npcName}
            isStreaming={isStreaming}
            isReadOnly={readOnly ?? false}
            tools={
              <GameChatMessages
                messages={messages}
                isStreaming={isStreaming}
                addToolOutput={addToolOutput ?? (async () => {})}
                readOnly={readOnly}
                sessionId={sessionId}
              />
            }
          />
        </SceneTransition>
      </div>

      {/* Jump to Live button */}
      {showJumpToLive && (
        <button
          type="button"
          onClick={scrollToLive}
          className={cn(
            "fixed bottom-6 right-6 z-50",
            "px-4 py-2 font-pixel text-[10px] uppercase tracking-wider",
            "border-2 rounded-none",
            "bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]",
            "hover:opacity-90 transition-opacity cursor-pointer",
            "shadow-lg"
          )}
          aria-label="Jump to live scene"
        >
          ↓ Jump to Live
        </button>
      )}
    </div>
  );
}

export default GamePageView;
