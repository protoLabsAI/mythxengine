# Long Conversation Rendering Research

**Date**: 2026-03-25
**Status**: Research complete — ready for architecture decision

---

## Scope and Context

This document researches how to handle long conversation/chat rendering at scale for the mythxengine chat-first game interface. The current architecture is:

- `useChat` (Vercel AI SDK v5) with a flat `UIMessage[]` array
- Messages stored in `localStorage` keyed by `sessionId`
- `GameChatMessages.tsx` renders the full array with no virtualization
- `content-visibility: auto` already applied to non-last messages (landed in PR #183)
- `experimental_throttle: 150` already set on `useChat`
- Scroll is manual (`scrollRef` + `scrollHeight` writes) — handoff 030 recommends `use-stick-to-bottom`

The question this research answers: **at what scale does the current approach break, what are the options when it does, and what is the right storage/UX architecture for a multi-session campaign?**

---

## 1. Chat Virtualization Approaches

### What production apps actually do

**Discord** uses React for its web client and internally implements a custom virtual scroll that renders only messages in or near the viewport. Their mobile engineering blog confirms they use recycling/reuse mechanisms for message components. The key insight from their architecture: they treat the message list as a separate concern from the message store — the store holds all messages, the view renders a window. For performance on large channels, Discord loads messages in paginated chunks (25–50 at a time) and makes bidirectional pagination work (scroll up to load older, WS push for new).

**Slack** uses a similar approach. Their public engineering writing confirms they lazy-load channel history and maintain a bounded in-memory message window — old messages are evicted from the DOM as you scroll further back, and re-fetched if you scroll back to them.

**Claude.ai and ChatGPT** take a different approach: they do NOT virtualize the message list. Claude.ai renders all messages from a conversation in a single scrollable column. This works because:

1. They enforce conversation length limits (Claude: ~200K tokens, roughly 100–300 back-and-forth turns before compaction triggers)
2. They use `content-visibility: auto` heavily on individual message blocks
3. AI assistant turns are structured as single long blocks, not a flood of short messages

The implication for mythxengine: Claude.ai's approach works for AI chat because message count is bounded by context window size (typically 50–200 messages before hitting limits). Discord's approach is needed when there is no artificial bound and messages can grow indefinitely.

### Virtualization library comparison

**react-window** (Brian Vaughn / Meta)

- Oldest and most conservative. Excellent for fixed-height items.
- Variable height requires a `VariableSizeList` with manually pre-measured sizes. You cannot measure-after-render without a workaround.
- No built-in streaming support, no auto-scroll-to-bottom, no sticky scroll.
- Not suitable for this use case. Messages containing markdown, images, and interactive cards have unknowable heights before render.

**TanStack Virtual** (`@tanstack/react-virtual`)

- Headless (no DOM opinion). You provide a scroll container and it gives you virtual items with computed positions.
- `measureElement` callback measures actual DOM height after render, updates the virtualizer's internal size map.
- Variable height is first-class.
- No built-in reverse scroll (load older messages above). This is the hardest part to implement correctly. The community recommends anchoring to bottom distance on scroll events and restoring it after prepending data. Several production developers have moved away from TanStack Virtual specifically for reverse-scroll chat use cases.
- No built-in "follow bottom" behavior. You must build this yourself.
- ~4KB gzipped. Most flexible for custom layouts.
- **Streaming gotcha**: the active streaming message grows in height on every token. The `measureElement` callback fires on every resize, which can cause scroll position jitter at the bottom if the virtualizer re-layouts while follow-bottom is active.

**react-virtuoso** (Georgi Stoichev)

- Component-based (not headless). Provides `<Virtuoso>` and `<VirtuosoGrid>`.
- Automatic height measurement via `ResizeObserver`. No pre-measurement needed.
- `followOutput` prop: when the user is at the bottom, new items cause auto-scroll. When the user scrolls up, auto-scroll pauses. This is exactly the behavior needed.
- `startReached` callback for reverse infinite scroll (load older messages above). This is the primary use case it was designed for.
- ~28KB gzipped — heavier than TanStack Virtual but significantly less code to write.
- **Streaming note**: the streaming message is the last item, which is growing. react-virtuoso handles this via ResizeObserver on each item; the bottom-follow will track the growth correctly as long as `followOutput` is set to `"smooth"` or `"auto"`.
- **`@virtuoso.dev/message-list`** is a commercial add-on package (separate pricing, not open source) that adds an imperative data management API specifically for AI chat (optimistic updates, streaming messages, date separators). The base `react-virtuoso` package is MIT-licensed and sufficient for most needs.

**Virtua** (`virtua`)

- ~3KB gzipped. Zero-config.
- Built-in reverse scrolling support (`<VList shift>` for scroll position preservation when prepending).
- Handles dynamic size measurement natively.
- Newer library (2023+), smaller community, less battle-tested documentation.
- Recommended as an alternative to TanStack Virtual by community members who hit reverse-scroll issues.

### Summary table

| Library          | Variable height      | Auto-scroll follow | Reverse load         | Streaming safe | Size | Complexity |
| ---------------- | -------------------- | ------------------ | -------------------- | -------------- | ---- | ---------- |
| react-window     | Manual/painful       | No                 | No                   | No             | 2KB  | Low        |
| TanStack Virtual | Yes (measureElement) | Manual             | Manual/fragile       | Needs care     | 4KB  | High       |
| react-virtuoso   | Yes (automatic)      | Yes (followOutput) | Yes (startReached)   | Yes            | 28KB | Medium     |
| Virtua           | Yes (automatic)      | Manual             | Yes (built-in shift) | Yes            | 3KB  | Medium     |

### Recommendation for this codebase

**At current scale (sessions up to ~200 messages): no virtualization needed.** The combination of `content-visibility: auto` (already applied) + `experimental_throttle: 150` (already applied) + `use-stick-to-bottom` (recommended in handoff 030) handles this scale well. `content-visibility: auto` skips paint/layout for off-screen elements without removing them from the DOM, giving most of the benefit of virtualization without the complexity.

**At scale requiring virtualization (200+ messages per session, or multi-session campaign view): react-virtuoso** is the right choice. Its `followOutput` + `startReached` + automatic height measurement handles all three hard problems (streaming growth, scroll anchoring, load-older) out of the box.

**The threshold to watch:** localStorage can store ~5MB per origin. A typical rich game session (with tool call results, markdown, image URLs) produces ~2–5KB per message turn. This means localStorage saturates around 1000–2500 message turns — well before virtualization becomes a rendering problem (~200–500 messages). The storage limit will force a migration to server-side storage before DOM rendering becomes a bottleneck.

---

## 2. Narrative Chunking / Act-Based UX

### How interactive fiction engines structure long narratives

**Ink** (Inkle Studios — used in Heaven's Vault, 80 Days, 1000xRESIST) is the most sophisticated narrative scripting language in active production use. Its structure maps directly onto the problem:

- **Knots** are the largest narrative unit — equivalent to chapters. Each knot has a name and can be diverted to from anywhere.
- **Stitches** are sub-sections within knots — equivalent to scenes within a chapter.
- **Diverts** are branching/transition points between knots: `-> chapter_two`.
- Ink's runtime maintains a `story.currentTags` array that carries metadata about the current scene — used by game engines to trigger UI transitions, music changes, or "act break" visual overlays.
- Crucially, Ink does not render a continuous chat log. Each knot renders its content, then the display clears or fades before the next knot begins. Long narratives do not accumulate into an infinite scroll.

**Twine** and **ChoiceScript** share this passage-based model: each node/passage is a discrete unit, and navigating to a new passage replaces (or scrolls past) the old one. There is no "infinite accumulation" of text in these engines.

The lesson: **professional interactive fiction engines deliberately do not use an infinite chat log model.** They use episodic display — show a chunk, clear or separate it, move on. The "chat log as game surface" model is a design choice that trades narrative clarity for conversational accessibility.

### How CRPGs handle journal/log systems

Baldur's Gate 3's journal system is instructive:

- Quest objectives are structured as a hierarchy: **categories** (quest groups) → **quests** → **objectives** (individual steps)
- Each objective has a priority; only the highest-priority active objective is surfaced.
- The journal is a **separate display** from the narrative log. The actual in-game narrative happens in 3D space and dialogue cutscenes; the journal is a reference layer.
- **The gameplay log** (dice rolls, combat outcomes, spell effects) is a separate drawer/panel, not mixed into the narrative.

This separation — narrative in the scene, mechanical events in the log, quest state in the journal — maps onto mythxengine's existing architecture: `NarrativeChat` (story), `GameLogDrawer` (mechanical events), `HudBar` (quest/state summary). The architecture is already correct.

### AI storytelling tools

**NovelAI** manages long sessions via three explicit layers:

1. **Memory field**: A persistent summary the writer maintains manually. Injected into every model call as a prefix. Not shown in the story view.
2. **Lorebook**: Condition-triggered entries. When a keyword appears in recent context, the associated lorebook entry is injected. Used for character descriptions, location details, world rules.
3. **Author's Note**: Injected very close to the current context (high priority). Used for tone, immediate scene directives, or "we are now in chapter 4" signals.

The story view itself does not have chapters or acts. It is a continuous document. Writers use dinkus markers (`***`) to create scene breaks within the document, and these are recognized in training data as structural separators.

**AI Dungeon** uses a formal context budget split:

- **Required** (≤70% of tokens): System instructions, plot essentials (manually curated), story summary (auto-generated periodically), author's note, most recent action (always included)
- **Dynamic** (remaining space): Story cards (triggered by keywords), memory bank entries (similarity-ranked), history (as many recent actions as fit)

The key insight: AI Dungeon automatically prunes history when context is full, always keeping the most recent action. The oldest history falls off. Users do not see this happening; they simply notice the AI forgetting older details.

**The "chapter" concept in AI narrative UX:** There is no mainstream precedent for a chat-based AI storytelling app that groups messages into visual act/chapter sections in the scrolling chat view itself. The closest examples are date-separator dividers in messaging apps (WhatsApp, iMessage). The design space is open — mythxengine could pioneer this if desired.

### What this means for mythxengine's design space

An "act break" or "scene divider" in the chat UI would be a thin separator row inserted between message groups. This requires:

1. Tagging messages with act/scene metadata at generation time (the agent adds a tool call or event)
2. The chat renderer detecting these markers and rendering a visual divider
3. The divider could show: act name, in-game timestamp, location

This is achievable with the current architecture since tool calls already render as `ToolUIPart` items in the message stream. A `scene_break` tool with no visible UI card — just a divider row — would be a clean implementation.

---

## 3. Conversation Summarization / Condensation

### How AI apps handle context window limits

**Claude (Anthropic)**: Automatic conversation compaction triggers around 50,000+ tokens. The process:

1. Claude scans the full conversation history
2. Identifies high-value content (decisions, code, key narrative beats)
3. Summarizes older segments while keeping recent messages verbatim
4. Displays: "Compacting our conversation so we can keep chatting..." with a progress bar

The user sees the compaction happening explicitly. The summary replaces older message blocks in the visible UI — those messages are not accessible after compaction.

**ChatGPT**: Uses a sliding window approach at the API level. The UI does not explicitly show when messages fall out of context. Long conversations may show an indicator that some earlier context is no longer active.

**Claude Code (this tool)**: Exposes context window percentage in real-time below the prompt line. Provides `/compact` and `/clear` commands. This is the most transparent design — users know exactly how full the context is and can act before hitting the limit.

### Hierarchical summarization patterns

Production patterns (from mem0.ai research and getmaxim.ai):

```
Immediate working memory:  Last N messages, verbatim
Episodic memory:           Summaries of message groups, compressed
Semantic memory:           Key facts extracted, stored as key-value pairs
```

The trigger for summarization is typically token count (e.g., "compress when >50% of context window is consumed"). The compression target is typically the oldest 50% of messages that are not in immediate working memory.

### UX patterns for collapsed context

**The "previously on..." approach**: A collapsed row in the chat that reads something like:

> `[Earlier in this session: You entered the Thornveil Forest, met Aryn the scout, and learned the bandit captain's name is Morrow. The patrol routes were mapped. —Summarized]`

Clicking expands it to show the raw messages it replaced. This is similar to how email clients thread and collapse older messages in a long thread.

**The "session boundary" approach**: Do not summarize within a session. Summarize between sessions. When a user returns to a campaign after a previous session, show:

> `--- Last Session (3 days ago) ---`
> `[Summary: The party cleared the Thornveil bandit camp, rescued the hostages, and learned Morrow was working for the Merchant Guild.]`
> `--- This Session ---`

This is a lower-complexity pattern because the summarization only happens once, at session close/open, rather than continuously.

### What mythxengine should build

Given that `useChat` stores messages in `localStorage` per `sessionId`, the immediate concern is not context window size (the agent already manages its own context via the `/api/chat` route's system prompt + tool calls) but localStorage capacity.

The practical storage architecture should be:

1. **Current session (active)**: Full `UIMessage[]` in `useChat` state + `localStorage`
2. **Previous sessions**: Compressed summary stored as a `UIMessage` with role `assistant` and a `[SESSION_SUMMARY:...]` prefix (already filtered from API calls by the `prepareSendMessagesRequest` transform)
3. **Session boundary display**: A visual divider in `GameChatMessages` that renders when it detects a session-boundary message, showing the session summary collapsed/expandable

This requires no external summarization call during gameplay — summaries can be generated by the agent at session close, or lazily generated when a session is loaded as context for a new session.

---

## 4. Performance Strategies

### content-visibility: auto (already partially implemented)

Current state in codebase: `GameChatMessages.tsx` already applies `content-visibility: auto` + `contain-intrinsic-size: auto 120px` to all messages except the last (streaming) one. This was introduced in the same batch as the chat-first pivot.

Key characteristics (now Baseline, September 2025 — all three browser engines):

- Skips layout, paint, and compositing for off-screen elements
- `contain-intrinsic-size` prevents scrollbar thrash by reserving approximate height for skipped elements
- Measurable benefit starts at ~30–50 messages; at 50+ messages, initial render can be 5–7x faster
- Does NOT remove elements from the DOM (unlike virtualization). Memory use is unchanged.
- Search-in-page (Cmd+F) still works (elements are in the DOM)
- Does NOT cause scroll position issues because elements are still present

The current implementation is correct. The only refinement needed: the `120px` estimate may be too small for tool call result cards (DiceRollCard, AttackResultCard, etc.), which can be 200–300px. A better estimate is `180px`, which reduces scrollbar thrash on mixed-content conversations. This is a one-line change.

### Incremental/progressive rendering

The current approach renders all messages on mount from `localStorage`. At 100+ messages this causes a visible re-render flash on page load. Two strategies:

**Option A: Render last N on mount, load rest on scroll-up**
Load only the last 50 messages into `useChat` initial state. When the user scrolls to the top of the chat, load the previous 50. This is the Discord pattern. Requires splitting localStorage into pages or storing messages in chunks.

**Option B: Render all, but defer via `useDeferredValue`**
Use React's `useDeferredValue` on the messages array. The urgent render shows the last 20 messages immediately; the deferred render catches up with older messages. No pagination logic needed, but the UX shows a flash of partial history on mount.

Option A is more correct but more engineering. Option B is a 3-line change. Option B is the right first step.

### DOM recycling

True DOM recycling (where a fixed pool of nodes is reused as you scroll) is what react-virtuoso and virtua implement. The current `content-visibility: auto` approach does not recycle — elements stay in the DOM but skip rendering. At very high message counts (500+), DOM node count itself becomes a memory problem even if rendering is skipped.

The practical number: Chrome's DevTools memory profiler shows a chat message DOM subtree of ~50–100 nodes per complex message (including tool card components). At 500 messages, that is 25,000–50,000 DOM nodes. This is the threshold where `content-visibility: auto` stops being sufficient and virtualization becomes necessary.

### Message batching

The current `experimental_throttle: 150` means React re-renders at most once per 150ms during streaming. This is slightly higher than what handoff 030 recommended (50ms) — the current 150ms value was already committed. At 150ms throttle, a 2000-token stream (~1 second at typical Claude speed) triggers roughly 6–7 renders instead of ~200 unthrottled. This is acceptable.

The scroll behavior is the remaining issue — handoff 030 recommends `use-stick-to-bottom` to replace the current manual scroll logic. That is an independent concern from virtualization.

### Streaming messages alongside virtualized history

This is the hardest part of combining virtualization with AI streaming. The specific problem:

When the last message in a virtualized list is growing (streaming), the virtualizer must:

1. Keep measuring the growing item (via ResizeObserver)
2. Keep the scroll position at the bottom (follow output)
3. Not cause layout jitter as the item height changes repeatedly

How each library handles it:

- **react-virtuoso**: `followOutput="smooth"` tracks item growth via ResizeObserver. The component author explicitly designed for this use case. Works correctly in production.
- **TanStack Virtual**: `measureElement` fires on every resize, which can cause jitter. Community workaround: exempt the last item from measurement during streaming, use a sentinel element instead.
- **Virtua**: Uses MutationObserver + ResizeObserver combo, handles streaming well but with less documentation than react-virtuoso.

**The `use-stick-to-bottom` + `content-visibility: auto` approach (current direction)** sidesteps this entirely by not virtualizing at all. The streaming message is the last DOM element; `use-stick-to-bottom` uses ResizeObserver on the content container, not individual items. This is simpler and correct for the current scale.

---

## 5. Storage and Retrieval Patterns

### The current localStorage architecture and its limits

```
localStorage key: "mythx-chat-{sessionId}"
Value: JSON.stringify(UIMessage[])
Filtered: [SYSTEM:*] messages excluded
```

Storage capacity: ~5MB per origin (browser-imposed). A `UIMessage` with a long assistant response and several tool call results is ~2–5KB serialized. A rich 2-hour session might produce 80–150 message turns = 160–750KB. Multi-session campaigns will hit the localStorage limit around 7–30 sessions.

The limit is not "will this ever fill up?" but "when does it become a problem?" At 1 session/week with moderate play, you hit the limit in roughly 3–6 months.

### Separating full log from rendered view

The right architecture is a two-layer system:

```
Layer 1 — Full Event Log (canonical)
  Stores: all events, tool calls, results, timestamps, session IDs
  Format: structured event objects (see event sourcing below)
  Storage: server-side database (session already exists in SQLite via game loop service)

Layer 2 — Rendered Chat View (derived)
  Stores: UIMessage[] for the current active session only
  Format: AI SDK UIMessage format for direct use in useChat
  Storage: localStorage (ephemeral, evictable, ~1 session's worth)
```

The key insight: **UIMessage[] is a display format, not a source of truth.** It should be derivable from the full event log. Storing it in localStorage is a fast-path optimization for initial load, not the canonical store.

### Structured narrative storage vs flat message arrays

**Flat message arrays (current)**: Simple. Works with `useChat` directly. Cannot be queried or reconstructed by chapter/act. Information is embedded in text, not structured.

**Event sourcing approach**: The game already emits typed events through the EventBus (`DICE_ROLLED`, `CHARACTER_UPDATED`, `AGENT_NARRATION`, etc.). These are the canonical game events. The chat message log is a projection of these events plus the AI's narrative text.

For long-term campaigns, the ideal storage is:

```typescript
type GameEvent =
  | { type: "NARRATIVE"; sessionId: string; turn: number; content: string; timestamp: string }
  | { type: "DICE_ROLLED"; sessionId: string; expression: string; result: number; ... }
  | { type: "COMBAT_STARTED"; sessionId: string; combatants: string[]; ... }
  | { type: "SCENE_CHANGED"; sessionId: string; actName: string; location: string; ... }
  // ... all existing EventBus event types
```

The full event log can be:

1. Replayed to reconstruct any game state
2. Queried to generate session summaries
3. Filtered to produce the `UIMessage[]` for the chat view
4. Grouped by act/scene for structured narrative display

The game already stores session state as JSON files via `@mythxengine/storage`. Extending this to include a full event log alongside the session state file is the next architectural step.

### Reconstructing narrative from structured events

Two approaches:

**Approach A: Events → Chat messages at view time**
Store events. When rendering the chat, translate events into `UIMessage[]` on the fly. Expensive on large logs; requires stable event → message mapping.

**Approach B: Events + cached projections**
Store events as canonical log. Also store a "rendered view cache" (`UIMessage[]` for recent sessions). On load, serve the cached projection. On cache miss, regenerate from events.

Approach B is what production event-sourced systems use. It matches the existing architecture: the SQLite session state is the projection; the event log is the source of truth.

### How to reconstruct narrative from events specifically

The EventBus already publishes events with enough information for reconstruction. The missing piece is narrative text — `DICE_ROLLED` events do not contain the GM's narrative framing of the roll. Two options:

1. Attach narrative text to mechanical events at emission time ("Roll for stealth: Aryn rolls 14 — partial success. The guard hesitates.")
2. Store narrative text separately from mechanical events and join them by turn number at reconstruction time.

Option 1 is simpler and is how Stream Chat's message threading works — each message carries its full display content. Option 2 is more flexible for generating different narrative styles from the same mechanical events (e.g., recapping in a different tone).

### Session pagination pattern for the Vercel AI SDK

The AI SDK's `useChat` hook accepts `initialMessages` to pre-populate the chat on mount. The pattern for paginated session history:

```typescript
// On session load:
// 1. Fetch last 50 messages from server (or localStorage)
// 2. Pass as initialMessages to useChat
// 3. Store an "older messages" pointer in state

const [hasOlderMessages, setHasOlderMessages] = useState(true);
const [allMessages, setAllMessages] = useState<UIMessage[]>([]);

// When user scrolls to top:
const loadOlderMessages = async () => {
  const older = await fetchMessagesPage(sessionId, olderThan: allMessages[0].id);
  setMessages([...older, ...messages]);
};
```

The AI SDK does not provide this pagination built-in — it is a consumer concern. The `prepareSendMessagesRequest` hook can be used to send only the last N messages to the API (avoiding sending the full history on every request), which is the primary reason to paginate beyond localStorage capacity.

---

## 6. Cross-cutting Findings for mythxengine

### Current state is healthy for current scale

The existing implementation — flat `UIMessage[]`, `localStorage`, `content-visibility: auto`, `experimental_throttle: 150` — handles single sessions up to ~200 messages without performance issues. This covers essentially all current play sessions.

### The next three things that matter (ordered by when they become pressing)

**Soon (as localStorage fills up across sessions):**
A server-side message store is needed. The game already has SQLite session storage via `@mythxengine/storage`. Extending it to store chat message history in the session record is the right move. `localStorage` becomes a local cache, not the store. This unlocks cross-session narrative features.

**Medium-term (as single sessions get longer):**
Implement the `use-stick-to-bottom` + `MemoizedMarkdown` stack from handoff 030. Then add `useDeferredValue` for initial render. These three changes handle sessions up to ~400–500 messages without virtualization.

**Longer-term (multi-session campaign view, or 500+ messages):**
Add `react-virtuoso` with `followOutput` + `startReached`. Migrate from `content-visibility: auto` (elements still in DOM) to true DOM virtualization (elements removed when off-screen). At this scale, also implement act/session dividers.

### The act-break / narrative divider pattern

No mainstream AI chat or interactive fiction app currently implements visual act/chapter grouping in a continuous chat scroll. The pattern is pioneered in messaging apps as date separators. For mythxengine, the right mechanism:

1. The agent emits a `frame_scene` tool call (already exists) when a new scene begins
2. `GameChatMessages` detects scene framing tool results and renders a thin divider row
3. The divider shows: act/scene name + in-game timestamp (from game state) + location
4. The divider is a regular item in the message array (rendered via `MemoizedMessageRenderer`) — no special handling needed

This requires zero new infrastructure — the `frame_scene` tool already exists. It just needs a visual treatment in the tool card renderer rather than being hidden.

### Context compaction UX

When a session grows long enough that the agent's context must be managed, the UI should:

1. Show a context gauge in `HudBar` (percentage or token count indicator)
2. Display a "Session Summary" collapsed block at the start of the chat after compaction
3. The summary block is a special `UIMessage` with `role: "assistant"` and a `[SESSION_SUMMARY:]` prefix (already filtered from API calls)

Claude Code's pattern (visible context %, explicit `/compact` command) is the right reference. For a game, a "story so far" recap before each session start is the natural game equivalent.

---

## Library Recommendations (Summary)

| Need                             | Recommendation                            | When               |
| -------------------------------- | ----------------------------------------- | ------------------ |
| Scroll behavior during streaming | `use-stick-to-bottom` (handoff 030)       | Now                |
| Markdown re-render cost          | `MemoizedMarkdown` (handoff 030)          | Now                |
| Off-screen render skip           | `content-visibility: auto` (already done) | Done               |
| Initial render flash             | `useDeferredValue` on messages array      | Soon               |
| Session persistence              | Server-side store + localStorage cache    | Soon               |
| DOM virtualization               | `react-virtuoso` with `followOutput`      | 500+ messages      |
| Reverse scroll (load history)    | `react-virtuoso` `startReached`           | Multi-session view |
| Act/scene dividers               | `frame_scene` tool card → visual divider  | Design decision    |
| Context compaction UX            | "Story so far" session summary block      | Multi-session      |

---

## Sources

- [React Virtuoso — Official Site](https://virtuoso.dev/)
- [React Virtuoso — GitHub](https://github.com/petyosi/react-virtuoso)
- [VirtuosoMessageList Announcement — GitHub Discussion #1064](https://github.com/petyosi/react-virtuoso/discussions/1064)
- [Virtua — GitHub](https://github.com/inokawa/virtua)
- [TanStack Virtual — Official Docs](https://tanstack.com/virtual/latest)
- [TanStack Virtual — LogRocket Performance Guide](https://blog.logrocket.com/speed-up-long-lists-tanstack-virtual/)
- [TanStack Virtual Reverse Scroll Discussion](https://github.com/TanStack/virtual/discussions/195)
- [react-window vs react-virtualized — LogRocket](https://blog.logrocket.com/react-virtualized-vs-react-window/)
- [content-visibility: auto — web.dev](https://web.dev/articles/content-visibility)
- [content-visibility Baseline Sept 2025 — web.dev](https://web.dev/blog/css-content-visibility-baseline)
- [AI SDK UI: Chatbot Message Persistence — ai-sdk.dev](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence)
- [AI SDK v5 — Vercel Blog](https://vercel.com/blog/ai-sdk-5)
- [LLM Chat History Summarization Guide — mem0.ai](https://mem0.ai/blog/llm-chat-history-summarization-guide-2025)
- [Context Window Management Strategies — getmaxim.ai](https://www.getmaxim.ai/articles/context-window-management-strategies-for-long-context-ai-agents-and-chatbots/)
- [Context Rot — producttalk.org](https://www.producttalk.org/context-rot/)
- [Claude's Conversation Compacting — ajeetraina.com](https://www.ajeetraina.com/understanding-claudes-conversation-compacting-a-deep-dive-into-context-management/)
- [AI Dungeon: What Goes Into Context — help.aidungeon.com](https://help.aidungeon.com/faq/what-goes-into-the-context-sent-to-the-ai)
- [NovelAI Memory and Lorebooks — toolify.ai](https://www.toolify.ai/ai-news/enhancing-novel-ai-gameplay-with-memory-and-lorebooks-4724)
- [Ink Narrative Language Documentation — inkle/ink GitHub](https://github.com/inkle/ink/blob/master/Documentation/WritingWithInk.md)
- [Baldur's Gate 3 Journal Structure — BG3 Modding Wiki](https://docs.baldursgate3.game/index.php?title=Journal_Structure_Overview)
- [GetStream VirtualizedMessageList Docs](https://getstream.io/chat/docs/sdk/react/components/core-components/virtualized_list/)
- [Virtua npm](https://www.npmjs.com/package/virtua)
- [Discord Supercharging Mobile Performance Blog](https://discord.com/blog/supercharging-discord-mobile-our-journey-to-a-faster-app)
