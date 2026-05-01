# Streaming Chat UX Research

# Smooth Text Streaming for AI-Generated Narrative

Date: 2026-03-25
Status: Research complete — ready for implementation

---

## Current State Diagnosis

File: `apps/web/src/components/chat/GameChatMessages.tsx`

The current scroll implementation (lines 1080–1115) has three specific problems:

1. **Hard instant jump on every token.** `scrollRef.current.scrollTop = scrollRef.current.scrollHeight` is a synchronous DOM write with no easing. Every token causes a discrete, visible scroll jump.

2. **Re-renders on every token with full ReactMarkdown re-parse.** `AssistantTextBubble` passes the full growing string to `<ReactMarkdown>` on every render. Every token arriving triggers a full lex + parse + VDOM diff of the entire message content. In a long narrative response this becomes exponentially slower as the message grows.

3. **Scroll lock resets only on stream end.** `userScrolledUpRef` resets to `false` when streaming stops, but there is no "scroll to bottom" affordance — the user has no escape hatch to return to the bottom while still streaming.

4. **10px threshold is too tight.** At 10px, a single line of text added at the bottom can push the user outside the threshold mid-stream, causing the auto-scroll to stop prematurely even when the user intends to follow along.

5. **`useEffect` dependency on `messages` array reference fires on every token.** The `scrollToBottom` effect runs on every AI SDK message update, which during streaming is every individual token. This combines poorly with the synchronous DOM write.

---

## Technique 1: Replace Manual Scroll with `use-stick-to-bottom`

**This is the highest-impact single change.**

`use-stick-to-bottom` (by StackBlitz Labs) is a purpose-built zero-dependency library specifically designed for AI chat streaming. It uses velocity-based spring physics rather than duration-based easing, which adapts naturally to variable content sizes — exactly what streaming narrative text produces.

Key characteristics:

- Uses `ResizeObserver` to detect content growth, not a scroll event listener
- Correctly distinguishes user-initiated scrolls from programmatic animations without debouncing
- Works on Safari (does not rely on `overflow-anchor`, which Safari does not support)
- Exposes `isAtBottom` and `escapedFromLock` for building a "scroll to bottom" button
- Supports `damping`, `stiffness`, and `mass` parameters for tuning the spring feel

### Installation

```bash
pnpm add use-stick-to-bottom --filter @mythxengine/web
```

### Integration pattern for GameChatMessages

Replace the current `<ScrollArea ref={scrollRef}>` wrapper with the `StickToBottom` component and move the scroll logic out of the component entirely.

```tsx
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";

// ScrollToBottom button — shown only when user has scrolled up during streaming
function ScrollToBottomButton() {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();

  if (isAtBottom) return null;

  return (
    <button
      onClick={() => scrollToBottom()}
      className="absolute bottom-4 right-4 z-10 flex items-center gap-1 px-2 py-1
                 bg-[var(--surface-elevated)] border-2 border-[var(--accent)]/40
                 font-pixel text-[8px] uppercase text-[var(--accent)]
                 hover:border-[var(--accent)] transition-colors"
    >
      ↓ Latest
    </button>
  );
}

// Inside GameChatMessages render:
return (
  <div className="relative flex-1 min-h-0">
    <StickToBottom
      resize="smooth"
      initial="instant"
      className="h-full overflow-y-auto pixel-scrollbar"
      // Spring tuning — tighter than default for a crisp game feel
      damping={0.75}
      stiffness={0.08}
      mass={1.0}
    >
      <StickToBottom.Content className="p-3 space-y-3">{/* messages */}</StickToBottom.Content>
      <ScrollToBottomButton />
    </StickToBottom>
  </div>
);
```

After this change, delete the entire "Scroll helpers" block (lines 1080–1115). The library handles all of it: threshold detection, user scroll intent, resume on return to bottom, and spring-animated scrolling.

### Spring tuning guide

| Parameter   | Default | Effect                                                        |
| ----------- | ------- | ------------------------------------------------------------- |
| `damping`   | 0.7     | Higher = less bounce, settles faster. 0.75–0.85 for game feel |
| `stiffness` | 0.05    | Higher = snappier start. 0.08–0.12 for tighter response       |
| `mass`      | 1.25    | Higher = heavier inertia. 0.9–1.1 for lighter feel            |

The `resize` option controls animation mode when `ResizeObserver` detects content growth. Use `"smooth"` during streaming and `"instant"` for initial load/restore.

---

## Technique 2: `experimental_throttle` on `useChat`

This is a one-line change to `use-game-chat.ts` with a major rendering impact.

The Vercel AI SDK's `useChat` hook accepts `experimental_throttle` (number, in ms). Without it, every token from the AI triggers a React state update and a full component re-render cascade. With throttling set to 50ms, React batches all tokens received in that window into a single render — reducing renders from ~100/second to ~20/second.

```ts
// apps/web/src/hooks/use-game-chat.ts
const { messages, sendMessage, stop, status, setMessages, addToolOutput, error } = useChat({
  id: sessionId,
  transport,
  sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  experimental_throttle: 50, // Add this line
  onError: (err) => {
    console.error("[GameChat] Error:", err);
  },
});
```

**50ms is the recommended starting point.** It aligns with two 60fps frames and feels instantaneous to humans. If streaming feels choppy at 50ms (because tokens arrive slowly from the model), try 30ms. Do not go below 16ms (one frame) as you lose the batching benefit.

The AI SDK documentation confirms: "You can throttle the UI updates with the `experimental_throttle` option." The `experimental_` prefix indicates it may be renamed in a future version, but it is stable and actively used in production by the Vercel team's own examples.

---

## Technique 3: Memoized Markdown Rendering (Block-Level Caching)

**The problem:** `<ReactMarkdown>` re-parses the entire markdown string on every render. During streaming this happens 20–100 times per second. As the message grows, this gets exponentially slower because a 500-word response has far more work to lex than a 5-word one.

**The solution:** Parse the markdown string into discrete blocks (paragraph, heading, code block, etc.) using `marked.lexer()`, render each block as a separate memoized component, and use `React.memo` with a content equality check. Only the last block — the one currently being written — re-renders. All completed blocks are frozen.

### Installation

```bash
pnpm add marked --filter @mythxengine/web
```

### Implementation

```tsx
// apps/web/src/components/chat/MemoizedMarkdown.tsx
"use client";

import { marked } from "marked";
import { memo, useMemo } from "react";
import ReactMarkdown from "react-markdown";

function parseMarkdownIntoBlocks(markdown: string): string[] {
  const tokens = marked.lexer(markdown);
  return tokens.map((token) => token.raw);
}

const MemoizedMarkdownBlock = memo(
  ({ content }: { content: string }) => <ReactMarkdown>{content}</ReactMarkdown>,
  (prev, next) => prev.content === next.content
);
MemoizedMarkdownBlock.displayName = "MemoizedMarkdownBlock";

export const MemoizedMarkdown = memo(({ content, id }: { content: string; id: string }) => {
  const blocks = useMemo(() => parseMarkdownIntoBlocks(content), [content]);

  return (
    <>
      {blocks.map((block, index) => (
        <MemoizedMarkdownBlock content={block} key={`${id}-block-${index}`} />
      ))}
    </>
  );
});
MemoizedMarkdown.displayName = "MemoizedMarkdown";
```

Then in `AssistantTextBubble`, replace:

```tsx
// Before:
<ReactMarkdown>{content}</ReactMarkdown>

// After:
<MemoizedMarkdown content={content} id={id} />
```

The `id` prop needs to be the message ID passed down from the parent. Add it to `AssistantTextBubble`'s props. The block key `${id}-block-${index}` ensures React reconciles correctly — a new block appearing at the end gets a new key, while all previous blocks keep their keys and skip re-render.

### Performance expectation

With throttle at 50ms and memoized markdown:

- A 1000-token response triggers ~40 React renders instead of ~1000
- Each render re-parses only the last markdown block, not the entire message
- Full conversation re-renders (on mount/restore) still process all blocks but only once

---

## Technique 4: `smoothStream` Server-Side Transform

`smoothStream` is a Vercel AI SDK Core utility applied on the **server** (in the `/api/chat` route handler), not the client. It buffers the raw token stream from the model and releases chunks at clean boundaries — words, lines, or custom patterns — with a configurable delay between each chunk.

This addresses a specific problem: models (especially Claude) often emit tokens mid-word or in inconsistent chunk sizes. `smoothStream` normalizes this before it reaches the client, so the UI sees a more predictable stream.

```ts
// apps/agent/src/api/chat/route.ts (or wherever streamText is called)
import { streamText, smoothStream } from "ai";

const result = streamText({
  model,
  messages,
  system: systemPrompt,
  experimental_transform: smoothStream({
    chunking: "word", // release on word boundaries
    delayInMs: 15, // 15ms between words
  }),
});

return result.toUIMessageStreamResponse();
```

**Chunking options:**

- `"word"` — default, good for narrative prose. Releases complete words with their trailing space.
- `"line"` — good if the GM writes responses as clear paragraphs. Releases one full line at a time, giving a more paragraph-by-paragraph feel.
- `RegExp` — e.g., `/[.!?]\s+/` to release on sentence boundaries. Creates a sentence-by-sentence reading experience that pairs extremely well with game narrative.

**For game narrative, sentence-level chunking is worth testing:**

```ts
experimental_transform: smoothStream({
  chunking: /[.!?…]\s+/,
  delayInMs: 0, // no additional delay — sentence arrival cadence is already natural
});
```

This means the user reads complete sentences appearing rather than individual words — dramatically less visual noise, much more like reading a book.

**Important:** `smoothStream` is a server-side transform. It does not add artificial delay on top of the model's real latency — it just normalizes which characters are flushed together. The `delayInMs` adds a brief pause between chunks, which can be set to 0 if you don't want any artificial pacing.

---

## Technique 5: CSS Scroll Anchoring

`overflow-anchor: auto` is the browser's built-in mechanism for preventing layout shift when content is added above the current viewport. It is enabled by default in Chrome and Firefox. **It is not supported in Safari.**

For this app, `use-stick-to-bottom` handles the scroll anchoring problem via `ResizeObserver` in a cross-browser compatible way, so you do not need to manually manage `overflow-anchor`. This is one of the reasons to prefer that library over a hand-rolled scroll solution.

If you were rolling your own solution without the library, the manual approach is:

```css
/* Disable default anchoring on all children */
.chat-container * {
  overflow-anchor: none;
}

/* Enable only for the sentinel at the bottom */
.chat-anchor {
  overflow-anchor: auto;
  height: 1px;
}
```

```tsx
// Place this at the very end of the messages list
<div className="chat-anchor" ref={anchorRef} />
```

When the anchor is visible (user is at bottom), the browser keeps it pinned. When scrolled up, the anchor scrolls out of view and anchoring stops — so content added above does not drag the viewport. This works without any JavaScript scroll logic.

**Do not implement this if using `use-stick-to-bottom`** — the library implements equivalent behavior through ResizeObserver and will conflict.

---

## Technique 6: "Scroll to Bottom" Button

The current implementation has no affordance for a user who has scrolled up during streaming to return to the bottom. They must manually scroll down, or wait for the stream to end (which resets `userScrolledUpRef` and forces a jump on the next token).

With `use-stick-to-bottom`, the `isAtBottom` context value drives this cleanly:

```tsx
function ScrollToBottomButton() {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();

  return (
    <AnimatePresence>
      {!isAtBottom && (
        <motion.button
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          onClick={() => scrollToBottom()}
          className="absolute bottom-4 right-4 z-10 flex items-center gap-1
                     px-2 py-1 bg-[var(--surface-elevated)]
                     border-2 border-[var(--accent)]/50 font-pixel text-[8px]
                     uppercase tracking-wider text-[var(--accent)]
                     hover:border-[var(--accent)] hover:bg-[var(--surface)]"
        >
          ↓ Latest
        </motion.button>
      )}
    </AnimatePresence>
  );
}
```

This renders inside the `<StickToBottom>` tree where context is available. It appears the moment the user scrolls up during streaming and disappears when they return to the bottom.

**Without the library**, you would need to track this manually via a debounced scroll handler and a `useState` boolean, then call `scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })`.

---

## Technique 7: `content-visibility: auto` for Long Chat Histories

`content-visibility: auto` is a CSS property that tells the browser to skip rendering off-screen elements entirely — paint, layout, and compositing are all skipped. As of September 2025 it is Baseline (all three major engines support it). It is now safe to use.

For a chat container with 50+ messages, this prevents the full message list from being laid out on every render. Only the messages in or near the viewport are processed.

```css
/* Apply to individual message wrappers */
.chat-message {
  content-visibility: auto;
  /* Tell browser how much space to reserve — prevents scrollbar thrash */
  contain-intrinsic-size: auto 120px; /* approximate message height */
}
```

The `contain-intrinsic-size` companion property is critical. Without it, the browser assumes 0px height for off-screen items, which causes the scrollbar to jump as you scroll (the browser is recalculating actual heights). Setting it to an approximate value (120px covers a typical 2–3 line message) keeps the scrollbar stable.

In Tailwind:

```tsx
// Applied to the wrapping div of each message in MessageRenderer
<div className="[content-visibility:auto] [contain-intrinsic-size:auto_120px]">
  {/* message content */}
</div>
```

**Caveat:** This works best for completed messages. Applying it to the actively-streaming message would cause the browser to skip rendering it while it's updating, which is wrong. Apply only to messages that are not the last `isStreaming` message.

---

## Technique 8: Typewriter / Word-by-Word Effect

Two approaches exist, each with a different tradeoff.

### Option A: Server-side word buffering via `smoothStream`

The cleanest approach for this app. Use `smoothStream` with `"word"` chunking on the server and set `experimental_throttle: 50` on the client. The result is that whole words appear at a time rather than sub-word character fragments. No client-side animation code needed.

This is not a "typewriter" in the classic sense — words appear at the model's actual generation speed, not at an artificial fixed rate. This is the correct tradeoff for a game: you want responsiveness, not theater.

### Option B: Client-side character animation with decoupled display state

For a more deliberate typewriter feel — where narrative text types in at a fixed speed regardless of the model's actual generation speed — you can decouple the network stream from the display state.

```ts
// Conceptual hook — not yet in codebase
function useStreamingTypewriter(fullText: string, active: boolean) {
  const [displayText, setDisplayText] = useState("");
  const rafRef = useRef<number>(0);
  const posRef = useRef(0);
  const CHARS_PER_FRAME = 3; // tune this — higher = faster

  useEffect(() => {
    if (!active) {
      setDisplayText(fullText); // show all on completion
      return;
    }

    const animate = () => {
      posRef.current = Math.min(posRef.current + CHARS_PER_FRAME, fullText.length);
      setDisplayText(fullText.slice(0, posRef.current));
      if (posRef.current < fullText.length) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    rafRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafRef.current);
  }, [fullText, active]);

  return displayText;
}
```

The key insight: `posRef` tracks position in a ref (no re-render). `requestAnimationFrame` runs every ~16ms and advances by `CHARS_PER_FRAME` characters. At 3 chars/frame × 60fps = 180 chars/second — comfortable narrative reading speed.

**Critical:** When the stream ends (`active` becomes false), immediately show `fullText` — do not make the user wait for the animation to catch up to a long response.

**Tradeoff:** This approach hides how fast the model actually generates. A fast response will appear to type slowly; a slow response may never "catch up" to the display animation. For most game narrative use cases, Option A (server smoothing) is better — it shows real throughput without artificial lag.

### Motion Typewriter (paid — not recommended here)

Motion+ has a `<Typewriter>` component with intelligent backspacing when content changes. It costs a one-time Motion+ fee. Not the right fit for streaming content where the previous text is never removed — only appended.

---

## Implementation Priority

Based on impact vs. effort:

| Priority | Change                                             | Files Affected                                | Impact                                              |
| -------- | -------------------------------------------------- | --------------------------------------------- | --------------------------------------------------- |
| P0       | Add `experimental_throttle: 50` to `useChat`       | `use-game-chat.ts`                            | High — stops render thrashing immediately           |
| P0       | Replace scroll block with `use-stick-to-bottom`    | `GameChatMessages.tsx`                        | High — eliminates jump scrolling, adds user control |
| P1       | Add `MemoizedMarkdown` component                   | New file + `GameChatMessages.tsx`             | Medium-high — prevents exponential re-parse cost    |
| P1       | Add "↓ Latest" scroll button                       | `GameChatMessages.tsx` (inside StickToBottom) | Medium — critical UX for reading back during stream |
| P2       | Add `smoothStream` on server route                 | `/api/chat` route                             | Medium — word-level chunking, cleaner token display |
| P3       | Add `content-visibility: auto` to message wrappers | `GameChatMessages.tsx`                        | Low now, high at 50+ messages                       |

---

## Recommended Final Architecture

```
Server (/api/chat route):
  streamText(model, messages, {
    experimental_transform: smoothStream({ chunking: "word", delayInMs: 10 })
  })

Client (useGameChat hook):
  useChat({ experimental_throttle: 50, ... })

Client (GameChatMessages component):
  <StickToBottom resize="smooth" initial="instant" damping={0.75} stiffness={0.08}>
    <StickToBottom.Content>
      {messages.map(msg => (
        <div key={msg.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_120px]">
          <MessageRenderer message={msg} ... />
        </div>
      ))}
    </StickToBottom.Content>
    <ScrollToBottomButton />   {/* uses useStickToBottomContext */}
  </StickToBottom>

Client (AssistantTextBubble):
  <MemoizedMarkdown content={content} id={messageId} />
  (replaces <ReactMarkdown>{content}</ReactMarkdown>)
```

This stack eliminates all four of the diagnosed problems:

- Jump scrolling → replaced by spring-physics stick-to-bottom
- Per-token full re-parse → replaced by block-memoized markdown
- No scroll escape → replaced by ↓ Latest button
- 10px threshold that breaks too soon → threshold logic removed entirely (library handles it)

---

## Sources

- [Smooth Text Streaming in AI SDK v5 — Upstash Blog](https://upstash.com/blog/smooth-streaming)
- [Why React Apps Lag With Streaming Text and How ChatGPT Streams Smoothly — Akash Builds](https://akashbuilds.com/blog/chatgpt-stream-text-react)
- [AI SDK Markdown Chatbot with Memoization — ai-sdk.dev cookbook](https://ai-sdk.dev/cookbook/next/markdown-chatbot-with-memoization)
- [use-stick-to-bottom — stackblitz-labs GitHub](https://github.com/stackblitz-labs/use-stick-to-bottom)
- [use-stick-to-bottom Getting Started — DeepWiki](https://deepwiki.com/stackblitz-labs/use-stick-to-bottom/2-getting-started)
- [AI SDK smoothStream Reference — ai-sdk.dev](https://ai-sdk.dev/docs/reference/ai-sdk-core/smooth-stream)
- [AI SDK useChat Reference — ai-sdk.dev](https://ai-sdk.dev/docs/reference/ai-sdk-ui/use-chat)
- [Handling Scroll Behavior for AI Chat Apps — jhakim.com](https://jhakim.com/blog/handling-scroll-behavior-for-ai-chat-apps)
- [Intuitive Scrolling for Chatbot Message Streaming — tuffstuff9.hashnode.dev](https://tuffstuff9.hashnode.dev/intuitive-scrolling-for-chatbot-message-streaming)
- [Streaming Backends & React: Controlling Re-render Chaos — SitePoint](https://www.sitepoint.com/streaming-backends-react-controlling-re-render-chaos/)
- [prompt-kit ChatContainer docs — prompt-kit.com](https://www.prompt-kit.com/docs/chat-container)
- [CSS content-visibility — web.dev](https://web.dev/articles/content-visibility)
- [CSS content-visibility for React devs — DEV Community](https://dev.to/sebastienlorber/css-content-visibility-for-react-devs-4a3i)
- [overflow-anchor — MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_anchoring)
- [Motion Typewriter Component — motion.dev](https://motion.dev/docs/react-typewriter)
