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

import type { StreamTextTransform, TextStreamPart, ToolSet } from "ai";

const TOKEN_PATTERN = "[a-z_][a-z0-9_]*";

// Known Harmony / channel-format token names. Used to keep the
// wrapped-pair matcher tight — generic letter sequences appear in
// plenty of legitimate XML-shaped content, so we only collapse
// `<|A|>...<|B|>` pairs when both A and B are vocabulary tokens.
const HARMONY_TOKENS = [
  "start",
  "end",
  "channel",
  "message",
  "return",
  "call",
  "analysis",
  "commentary",
  "final",
  "system",
  "user",
  "assistant",
  "tool",
].join("|");

// Asymmetric block: <|TOKEN>...content...<TOKEN|>
// Backreference \1 forces both sides to use the SAME token name so
// `<|channel>thought<message|>` (mismatched) doesn't collapse the
// text between unrelated leak fragments.
const ASYMMETRIC_BLOCK = new RegExp(`<\\|(${TOKEN_PATTERN})>[\\s\\S]*?<\\1\\|>`, "g");

// Wrapped Harmony pair: <|T1|>...content...<|T2|> where T1 / T2 are
// known channel-format tokens. Strips the markers AND the reasoning
// between them (e.g. `<|start|>inner<|end|>` → ""). Restricted to the
// HARMONY_TOKENS vocabulary so non-channel text containing pipes
// doesn't get nuked.
const HARMONY_WRAPPED = new RegExp(
  `<\\|(?:${HARMONY_TOKENS})\\|>[\\s\\S]*?<\\|(?:${HARMONY_TOKENS})\\|>`,
  "g"
);

// Harmony well-formed token alone: <|TOKEN|>
const WELL_FORMED = new RegExp(`<\\|${TOKEN_PATTERN}\\|>`, "g");

// Orphan opener: <|TOKEN> (no closing pipe) — left over when the
// stream splits between the open marker and its close.
const ORPHAN_OPEN = new RegExp(`<\\|${TOKEN_PATTERN}>`, "g");

// Orphan closer: <TOKEN|> — same, mirror.
const ORPHAN_CLOSE = new RegExp(`<${TOKEN_PATTERN}\\|>`, "g");

/**
 * Run all channel-marker strippers in order. Block matchers come
 * first so we remove markers + their wrapped reasoning together;
 * standalone / orphan passes mop up partials left when the stream
 * splits mid-block.
 *
 * Order is load-bearing:
 *   1. ASYMMETRIC_BLOCK — `<|T>...<T|>` (same name both sides)
 *   2. HARMONY_WRAPPED — `<|T1|>...<|T2|>` (known Harmony tokens)
 *   3. WELL_FORMED — any leftover `<|T|>` singletons
 *   4. ORPHAN_OPEN / ORPHAN_CLOSE — half-leaked stream splits
 */
export function stripChannelMarkers(text: string): string {
  return text
    .replace(ASYMMETRIC_BLOCK, "")
    .replace(HARMONY_WRAPPED, "")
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
 * Generic over the `streamText` call's `TOOLS` so call sites can drop
 * the transform into `streamText({ experimental_transform })` without
 * an `as any` cast — `StreamTextTransform<TOOLS>` matches whatever
 * tool set the call site declares. The transform body only inspects
 * whether a chunk is `text-delta`, so the generic parameter is purely
 * type-side; it doesn't affect runtime behavior.
 */
export function channelMarkerTransform<TOOLS extends ToolSet>(): StreamTextTransform<TOOLS> {
  return () =>
    new TransformStream<TextStreamPart<TOOLS>, TextStreamPart<TOOLS>>({
      transform(chunk, controller) {
        if (chunk.type === "text-delta") {
          // AI SDK v6's `text-delta` variant carries `text: string`.
          // Earlier in-stream chunks observed in some routes also
          // expose a `delta` field, so we defensively strip whichever
          // one the runtime gave us. If both keys exist on the same
          // chunk we sanitize both — earlier code returned after
          // stripping `delta`, which would have left `text` un-
          // filtered. The chunk is dropped only if every originally-
          // present text field becomes empty after stripping.
          const c = chunk as TextStreamPart<TOOLS> & { delta?: string; text?: string };
          const hasDelta = typeof c.delta === "string";
          const hasText = typeof c.text === "string";
          if (hasDelta || hasText) {
            const next = { ...c };
            let emptied = true;
            if (hasDelta) {
              next.delta = stripChannelMarkers(c.delta as string);
              if (next.delta.length > 0) emptied = false;
            }
            if (hasText) {
              next.text = stripChannelMarkers(c.text as string);
              if (next.text.length > 0) emptied = false;
            }
            if (emptied) return; // drop chunks whose only content was a leaked marker
            controller.enqueue(next as TextStreamPart<TOOLS>);
            return;
          }
        }
        controller.enqueue(chunk);
      },
    });
}
