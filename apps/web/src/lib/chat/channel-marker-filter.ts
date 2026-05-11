/**
 * Strip Harmony-style channel-marker leaks from streamed text.
 *
 * Some open-weight models (notably the gpt-oss / Harmony-format
 * family) occasionally leak their reasoning channel tokens into the
 * output stream — e.g. literal text like `<|channel>thought<channel|>`
 * appearing in the player-visible chat. These are tokenizer special
 * tokens that should never reach the user.
 *
 * This module exposes two helpers:
 *
 * 1. `stripChannelMarkers(text)` — pure string filter for one-shot
 *    cleanup (event-bus broadcasts, persisted message bodies).
 * 2. `channelMarkerTransform()` — an AI SDK `experimental_transform`
 *    factory that strips markers from streaming text-delta chunks
 *    before they hit the response writer.
 *
 * Both apply the same regex set, kept deliberately narrow:
 * - **Full block**: `<|TOKEN>...<TOKEN|>` and `<|TOKEN|>...<|TOKEN|>`
 *   forms — strips marker + interior content + closing marker. This
 *   removes both the special-token bytes AND the leaked reasoning
 *   they wrap (which the user would otherwise read as gibberish).
 * - **Orphan open**: `<|TOKEN>` and `<|TOKEN|>` alone — when the
 *   closing marker is missing or split across deltas.
 * - **Orphan close**: `<TOKEN|>` alone — same.
 *
 * The token names accepted are restricted to a known Harmony /
 * channel vocabulary plus generic underscore-letter names, so the
 * filter doesn't accidentally chew through legitimate text that
 * happens to contain pipes or angle brackets (e.g. a code snippet).
 */

const TOKEN_PATTERN = "[a-z_][a-z0-9_]*";

// Full block: <|TOKEN>...content...<TOKEN|>
// Content is non-greedy so back-to-back blocks don't collapse.
const FULL_BLOCK = new RegExp(`<\\|${TOKEN_PATTERN}>[\\s\\S]*?<${TOKEN_PATTERN}\\|>`, "g");

// Harmony well-formed token: <|TOKEN|>
const WELL_FORMED = new RegExp(`<\\|${TOKEN_PATTERN}\\|>`, "g");

// Orphan opener: <|TOKEN> (no closing pipe) — left over when the
// stream splits between the open marker and its close.
const ORPHAN_OPEN = new RegExp(`<\\|${TOKEN_PATTERN}>`, "g");

// Orphan closer: <TOKEN|> — same, mirror.
const ORPHAN_CLOSE = new RegExp(`<${TOKEN_PATTERN}\\|>`, "g");

/**
 * Run all channel-marker strippers in order. Full-block first so we
 * remove markers + the wrapped reasoning together; orphan passes pick
 * up partials left when the stream split mid-block.
 */
export function stripChannelMarkers(text: string): string {
  return text
    .replace(FULL_BLOCK, "")
    .replace(WELL_FORMED, "")
    .replace(ORPHAN_OPEN, "")
    .replace(ORPHAN_CLOSE, "");
}

/**
 * AI SDK `experimental_transform` factory — wraps a streamText call
 * so its `text-delta` parts have channel markers stripped before
 * landing in the parent UI stream. Non-text parts pass through
 * untouched.
 *
 * The transform is per-chunk (no cross-chunk buffering) for now,
 * which means a marker split across two deltas (e.g. `<|chan` arrives
 * in chunk N and `nel>` in chunk N+1) can still leak through. In
 * practice the observed leaks are single-chunk; if cross-chunk
 * splits show up in telemetry we'll upgrade to a buffered state
 * machine here without changing the call sites.
 *
 * Typed loosely (`TransformStream<unknown, unknown>`) and cast at
 * the call site so this module doesn't pull in `ai`'s generic
 * `TextStreamPart<TOOLS>` and its tool-set parameter — the filter
 * only cares about whether a chunk is `text-delta`, not which tools
 * are in play.
 */
type TransformFactoryArgs = { tools: unknown; stopStream: () => void };
export type ChannelMarkerTransformFactory = (
  args: TransformFactoryArgs
) => TransformStream<unknown, unknown>;

export function channelMarkerTransform(): ChannelMarkerTransformFactory {
  return () =>
    new TransformStream({
      transform(chunk, controller) {
        if (
          chunk &&
          typeof chunk === "object" &&
          (chunk as { type?: string }).type === "text-delta"
        ) {
          const c = chunk as { type: string; delta?: string; text?: string; [k: string]: unknown };
          // AI SDK v6 uses `delta` for the in-stream property name and
          // `text` once chunks are routed to the UI stream. Strip
          // whichever field the runtime gave us so the filter doesn't
          // depend on which call site invoked the transform.
          if (typeof c.delta === "string") {
            const cleaned = stripChannelMarkers(c.delta);
            if (cleaned.length === 0) return; // drop empty deltas
            controller.enqueue({ ...c, delta: cleaned });
            return;
          }
          if (typeof c.text === "string") {
            const cleaned = stripChannelMarkers(c.text);
            if (cleaned.length === 0) return;
            controller.enqueue({ ...c, text: cleaned });
            return;
          }
        }
        controller.enqueue(chunk);
      },
    });
}
