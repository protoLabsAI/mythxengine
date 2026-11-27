# Scene-Based UI Paradigms for Narrative RPG

Research into visual novel engines, scene layout templates, streaming text, page
virtualization, transitions, and graphic novel layout patterns — synthesized into
concrete React/Next.js recommendations for MythxEngine's pixel-art RPG aesthetic.

**Context:** Multiplayer, all players share a live "current page" synced via
WebSocket. Players can browse back independently. GM text streams top-to-bottom
with inline tool components. Interaction panels fire during streaming. Desktop-first,
pixel-art SNES aesthetic.

---

## 1. Visual Novel Engine Survey

### Ren'Py

Ren'Py is the most directly relevant reference because it defines the conventions
players associate with narrative games.

**Core layout model.** The screen is divided into three conceptual layers:

1. Background layer — full-bleed scene art (1280x720 default)
2. Character layer — sprites positioned at `left`, `center`, `right` slots
3. UI layer — dialogue box at bottom (60% width centered), name frame above it,
   menu overlaid in center when choices appear

The dialogue box occupies roughly the bottom 25% of screen height. Text is
constrained to the central 60% of the screen width — not full-bleed — to
prevent eye fatigue on wide monitors.

**Text pacing.** Ren'Py uses a "NVL" (Novel) mode vs "ADV" (Adventure) mode.
ADV mode shows one speaker's line at a time and clears between speakers. NVL mode
accumulates text on screen like a page, scrolling when full. NVL is the FF6/CT
model; ADV is the Ren'Py default. For a tabletop RPG, NVL mode is the right
mental model — the scene accumulates text until a transition happens.

**Key insight:** The dialogue box is persistent chrome; text inside it updates.
The background changes on scene transitions. The combination gives the feeling
of pages without literal pagination.

### Inkle / Ink

Ink's mental model is a document that grows downward. Choices appear inline
in the flow of text. After a choice is made, the selected option is visually
differentiated (greyed, struck through, or replaced by consequence text), and
the story continues below it.

**Key insight:** Ink never clears the screen. History accumulates. But the
"live" content is always at the bottom and visually distinct. This is the
correct model for "players can scroll back to history" — the page is one
continuous document, but the viewport always shows the current bottom.

**For streaming:** Ink's model maps well to streaming. Text appears at the
bottom; the viewport follows it. Inline choices interrupt the flow and wait
for input. This is exactly what `requestPartyActions` needs to do.

### Twine / Harlowe / Sugarcube

Twine's default model clears the screen on each passage and shows only
the current content. This is more like "pages" in the literal sense. Each
passage is a fresh screen with its own text and links. History is accessible
via the sidebar but not inline.

**Key insight:** Twine's passage model is what you want for the "current page"
concept. Each scene is a discrete unit that replaces its predecessor. But unlike
Twine, you need history navigation inline (like Ink's scroll-back), not in a
sidebar.

**The hybrid model for MythxEngine:** Take Twine's passage discreteness
(each scene is a typed unit with specific layout) combined with Ink's
accumulating scroll history. The "current page" is a typed scene component;
past pages are read-only history entries in the same scroll column.

---

## 2. Scene Layout Templates

The following templates are derived from analyzing how FF6, Chrono Trigger,
Ren'Py, and graphic novel conventions handle each scene type.

### 2.1 Opening / Splash Page

**Purpose:** World establishment, session start, chapter title.

**Layout:**

```
+----------------------------------------------+
|                                              |
|          [FULL-BLEED SCENE IMAGE]            |
|                                              |
|  +-----------------------------------------+|
|  |  font-pixel, large                       ||
|  |  CHAPTER I: THE STOLEN CROWN             ||
|  +-----------------------------------------+|
|  |  font-terminal, body size                ||
|  |  "Three days after the fall of..."       ||
|  +-----------------------------------------+|
|  |  [▶ Continue]                            ||
|  +-----------------------------------------+|
+----------------------------------------------+
```

**Implementation notes:**

- Image is `position: absolute; inset: 0; object-fit: cover` with a dark
  gradient overlay (`linear-gradient(to top, rgba(0,0,0,0.85) 40%, transparent)`)
- Text container is `position: absolute; bottom: 0; left: 0; right: 0`
- The title uses `font-pixel` (Press Start 2P); the intro text uses `font-terminal`
  (VT323) at ~16px for readability
- "Continue" button is a PixelWindow-styled button that emits the next action

**Pixel-art specific:** The gradient should use `steps()` in CSS if simulating a
dithered CRT gradient. Practically: use 4–6 discrete opacity stops rather than
a smooth gradient.

### 2.2 Exploration Page

**Purpose:** Location description, navigation, ambient detail.

**Layout:**

```
+--[CHARACTER BAR]-+--[SCENE IMAGE 16:9]----+--[ACTION PANEL]--+
|  [Portrait]      |                        |                  |
|  HP bar          |  [location art]        |  [Exits]         |
|  Stress bar      |                        |  > North Gate    |
|  [Portrait]      +------------------------+  > Market        |
|  HP bar          |  [NARRATIVE TEXT]      |  > Tavern        |
|  Stress bar      |  Streaming GM text...  |                  |
+------------------+  with inline events    +------------------+
```

**Implementation notes:**

- Scene image: fixed 16:9 aspect ratio, `object-fit: cover`, max-height ~40% of
  viewport. DO NOT allow it to scroll — it is chrome, not content.
- Narrative text area: vertically scrollable, grows downward. This is where
  streaming text appears. Auto-scrolls unless user has scrolled up (see
  Section 3).
- Action panel: appears when `get_available_leads` / navigation options are
  ready. Renders as a PixelWindow with chunky borders. Stays visible during
  streaming — players can browse exits while GM narrates.
- Character bar: persistent left column matching the existing `CharacterBar`
  component at 108px width.

**Key insight from FF6:** The scene image is reused across exploration turns
within the same location. It only changes when the location changes. This is
a render performance win — image is a controlled React prop, not streaming.

### 2.3 NPC Encounter / Dialogue Page

**Purpose:** Conversation with a named NPC.

**Layout:**

```
+------------------------------------------+
| [NPC PORTRAIT, left-aligned, 120px wide] |
| [Name frame above portrait]              |
|                                          |
| +--------------------------------------+ |
| | [Dialogue text, streaming]           | |
| |                                      | |
| | [Response A]  [Response B]           | |
| | [Response C]  [Free input]           | |
| +--------------------------------------+ |
+------------------------------------------+
```

**Implementation notes:**

- Portrait: 96px–128px, pixel-art `image-rendering: pixelated`, 2:3 aspect
  ratio (portrait orientation). Use placeholder avatar when no image exists.
- Name frame: uses PixelWindow `variant="ornate"` with `accentColor` matching
  NPC faction color.
- Dialogue text streams inside the box. The portrait stays static during
  streaming — it does not animate mouth/eyes (too complex for MVP).
- Response buttons appear when streaming completes OR when `requestPartyActions`
  fires. They can appear before streaming finishes (per your spec).
- Multiple players: each player's action panel is their own component. The
  host player sees all panels; joiners see only their own.

**Ren'Py lesson:** Keep the name frame visually distinct from the dialogue frame.
In Ren'Py they are separate elements with different backgrounds. This tells the
player at a glance "who is speaking" vs "what they're saying."

### 2.4 Combat Page

**Purpose:** Turn-based tactical combat.

**Layout:**

```
+--[INITIATIVE BAR, top, full width]------------------------------------------+
|  [Roz ▶] [Marco] | [Goblin A] [Goblin B] [Goblin C]                         |
+--[SCENE IMAGE, 16:9, reduced to ~30% height]--+--[COMBATANT STATUS]---------+
|                                               |  [Enemy A: ██░░░░ 8/20]     |
|  [battle backdrop]                            |  [Enemy B: ████░░ 12/20]    |
|                                               |  [Enemy C: dead]            |
+-----------------------------------------------+-----------------------------+
| [ACTION PANEL - active player's turn]                                       |
|  [Attack] [Defend] [Cast] [Item] [Flee]                                     |
|  > Roll Test: [Skill dropdown] [Position selector]                          |
+-----------------------------------------------------------------------------+
| [DICE / OUTCOME FEED - last 3 events]                                       |
|  🎲 Roz attacks Goblin A — Critical Hit! 14 damage                          |
|  🎲 Goblin B attacks Marco — Partial. 4 damage, Poison condition            |
+-----------------------------------------------------------------------------+
```

**Implementation notes:**

- Initiative bar is a horizontal scroll at top. Current turn has a `▶` indicator
  and a highlight border. (The old `TurnOrderBar` component was deleted as dead code in #1031; a new initiative bar would be built on GlyphKit.)
- Scene image is smaller in combat (30% height) because the action panel needs
  vertical space. Consider hiding it entirely on mobile.
- Combatant status panel replaces the navigation/action panel from exploration.
  It shows enemy HP bars. Player HP is in the character bar (left column).
- Action panel is the most interactive zone. Appears when it is THIS player's
  turn (`isMyTurn` prop). Uses the existing `PositionSelector` and skill components.
- Dice feed at bottom: last 3 events only. Older events scroll off. This maps
  to `GameEventFeed` but with a max-height constraint and only the most recent
  combat events.

**Key insight from CT/FF6:** Combat UI has two information layers — "who is
involved" (initiative/HP) and "what is happening now" (dice/outcome). These
should be spatially separate so the eye knows where to look.

### 2.5 Discovery Page

**Purpose:** Item pickup, clue reveal, lore unlock.

**Layout:**

```
+----------------------------------------------+
|  +-----------------------------------------+|
|  |  [ITEM IMAGE, centered, 64x64 pixel art] ||
|  |  glow animation (pixel-pulse)            ||
|  +-----------------------------------------+|
|  |  ▸▸ DISCOVERED ◂◂                        ||
|  |  "The Obsidian Key"                      ||
|  +-----------------------------------------+|
|  |  Lore text, font-terminal                ||
|  |  "An ancient key etched with..."         ||
|  +-----------------------------------------+|
|  |  [Add to Inventory]  [Examine Further]   ||
|  +-----------------------------------------+|
+----------------------------------------------+
```

**Implementation notes:**

- This is a modal-style overlay on top of the current page, NOT a full page
  transition. It appears as a centered PixelWindow with a darkened backdrop.
- The item image uses `animate-pixel-pulse` from globals.css.
- After the player acknowledges ("Add to Inventory"), the overlay dismisses and
  the narrative page continues streaming or awaiting input.
- Alternatively, this can be an inline event card that appears in the narrative
  stream rather than an overlay. Inline is less disruptive for multiplayer —
  all players see it in the same position in the stream.

**Recommendation:** Use inline cards (like the existing `ImageCard`,
`InventoryChangeCard`) for most discoveries. Reserve the modal/overlay treatment
for "critical story moments" — the final boss item, a major plot reveal.

### 2.6 Transition Page

**Purpose:** Time skip, location change, act break.

**Layout:**

```
+----------------------------------------------+
|                                              |
|         [ATMOSPHERIC IMAGE, full bleed]      |
|                                              |
|   +---------+                                |
|   | Day 3   |   font-pixel, small            |
|   | Morning |                                |
|   +---------+                                |
|                                              |
|   "Three days passed. The caravan arrived..."||
|   font-terminal, center-aligned              |
|                                              |
+----------------------------------------------+
```

**Implementation notes:**

- This is a brief page (1–3 seconds auto-advance, or tap to continue).
- The image fades or wipes in using `transition-pixel-scanline-in` (already
  defined in globals.css).
- Text appears after image settles, using the typewriter effect (see Section 3).
- In multiplayer, the host GM triggers the transition; all clients see it
  synchronized via WebSocket.

---

## 3. Streaming Text Presentation

### The Core Problem

Standard chat UI auto-scrolls to the bottom. Page-based UI needs text to
appear in a fixed viewport without the page scrolling — like watching
words appear on a screen, not like reading a chat log.

### Approach A: Fixed Viewport with Overflow (Recommended)

The narrative text area has a fixed height. Text streams in at the bottom.
When text fills the area, it scrolls internally (not the whole page).

```tsx
// Conceptual structure
<div
  className="narrative-viewport"
  style={{ height: "calc(100vh - headerH - footerH)", overflowY: "auto" }}
>
  {pages.map((page) => (
    <ScenePage key={page.id} page={page} />
  ))}
  {/* Live page always at bottom */}
  <LivePage streaming={isStreaming} />
  <div ref={bottomRef} /> {/* Auto-scroll anchor */}
</div>
```

**Scroll lock pattern:** When the user scrolls up (to read history), disable
auto-scroll. When they scroll back to the bottom, re-enable it.

```tsx
const SCROLL_THRESHOLD = 50; // px from bottom

function useScrollLock(containerRef: RefObject<HTMLElement>) {
  const [isLocked, setIsLocked] = useState(false); // locked = user scrolled up

  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsLocked(distanceFromBottom > SCROLL_THRESHOLD);
  }, [containerRef]);

  const scrollToBottom = useCallback(() => {
    if (isLocked) return;
    containerRef.current?.scrollTo({ top: containerRef.current.scrollHeight, behavior: "smooth" });
  }, [isLocked, containerRef]);

  return { isLocked, handleScroll, scrollToBottom };
}
```

### Approach B: Typewriter Effect

For dramatic text (opening scenes, boss encounters, critical revelations),
use character-by-character reveal.

**CSS-only typewriter (single line, fixed length):**

```css
.typewriter {
  overflow: hidden;
  white-space: nowrap;
  border-right: 2px solid var(--primary); /* cursor */
  animation:
    typing 2s steps(40, end),
    blink-caret 0.75s step-end infinite;
}

@keyframes typing {
  from {
    width: 0;
  }
  to {
    width: 100%;
  }
}

@keyframes blink-caret {
  from,
  to {
    border-color: transparent;
  }
  50% {
    border-color: var(--primary);
  }
}
```

**JavaScript typewriter for streaming text (recommended for GPT output):**

Since streaming text arrives character-by-character or chunk-by-chunk from the
AI SDK, you get typewriter effect for free. The trick is to NOT buffer and
re-render the whole text on each chunk — render the partial text as-is.

```tsx
// The AI SDK provides streaming text via useChat's messages array.
// Each text part updates in place. React re-renders incrementally.
// No custom typewriter logic needed — the stream IS the typewriter effect.

function StreamingText({ text }: { text: string }) {
  return (
    <p className="font-terminal text-base leading-relaxed">
      {text}
      {/* Blinking cursor while streaming */}
      <span className="animate-pixel-pulse inline-block w-2 h-3 bg-primary ml-0.5" />
    </p>
  );
}
```

**Paragraph-at-a-time reveal:** For a more "page" feeling, buffer complete
paragraphs and reveal them with a brief staggered entrance:

```tsx
function ParagraphReveal({ paragraphs }: { paragraphs: string[] }) {
  return (
    <>
      {paragraphs.map((para, i) => (
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.1, duration: 0.15 }}
          className="font-terminal text-base mb-3"
        >
          {para}
        </motion.p>
      ))}
    </>
  );
}
```

**Recommendation for MythxEngine:** Use streaming-as-typewriter (Approach B,
JS variant) for all normal narrative. Reserve the CSS typewriter for title
cards and scene headers. Use paragraph-staggered reveal only when transitioning
between past history pages and the live page.

### The "No Auto-Scroll" Rule

A page-based paradigm means text appears in a defined zone, not that the
whole viewport scrolls. The scene image, character bar, HUD, and action panel
are all fixed chrome. Only the narrative text area internally scrolls.

This is exactly how FF6's dialogue box works — the dialogue text scrolls inside
the window; the battle scene behind it does not move.

---

## 4. Page Virtualization

### Do You Actually Need Virtualization?

For a typical session: 50–100 "pages" of narrative. Each page is 200–500 words
plus 1–3 event cards. DOM element count per page: ~30–60 nodes. Total: 1,500–
6,000 nodes at session end. This is manageable without virtualization for most
sessions.

**Recommendation:** Do NOT virtualize initially. Use a simpler approach:
render all history but use `content-visibility: auto` on past pages to let
the browser skip paint for off-screen content.

```tsx
function HistoryPage({ page }: { page: ScenePage }) {
  return (
    <article
      className="scene-page"
      style={{ contentVisibility: "auto", containIntrinsicSize: "0 400px" }}
    >
      {/* page content */}
    </article>
  );
}
```

`containIntrinsicSize` gives the browser a size estimate so scrollbars remain
accurate even when content is skipped.

### When to Add Virtualization (> 200 pages)

If sessions become very long, use TanStack Virtual (successor to react-window):

```tsx
import { useVirtualizer } from "@tanstack/react-virtual";

function PageHistory({ pages }: { pages: ScenePage[] }) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: pages.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 400, // estimated page height in px
    overscan: 3, // render 3 pages above/below viewport
  });

  return (
    <div ref={parentRef} className="overflow-y-auto h-full">
      <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
        {virtualizer.getVirtualItems().map((virtualItem) => (
          <div
            key={virtualItem.key}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${virtualItem.start}px)`,
            }}
          >
            <ScenePageComponent page={pages[virtualItem.index]} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

**Key detail:** TanStack Virtual requires a `VariableSizeList` equivalent
(`useVirtualizer` with dynamic measurement) because scene pages have
variable heights (exploration page vs. combat page vs. dialogue page).
Use `virtualizer.measureElement` to measure actual heights after render.

### Intersection Observer for Live/History Split

The key UX decision: how do players know they are looking at history vs.
the live page? Use an IntersectionObserver to detect when the live page
leaves the viewport:

```tsx
function useIsAtLivePage(livePageRef: RefObject<HTMLElement>) {
  const [isAtLive, setIsAtLive] = useState(true);

  useEffect(() => {
    const el = livePageRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(([entry]) => setIsAtLive(entry.isIntersecting), {
      threshold: 0.1,
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [livePageRef]);

  return isAtLive;
}
```

When `!isAtLive`, show a sticky "Jump to Live" button at the bottom of the
viewport. This gives players full freedom to browse history without losing
the live session.

---

## 5. Page Transitions

### Existing Primitives in globals.css

The project already has all the transition keyframes needed:

| CSS class                       | Effect                        | Duration | Steps |
| ------------------------------- | ----------------------------- | -------- | ----- |
| `transition-pixel-scanline-in`  | Top-down wipe (clip-path)     | 200ms    | 4     |
| `transition-pixel-scanline-out` | Top-down wipe reverse         | 200ms    | 4     |
| `transition-pixel-flash-in`     | Brightness flash fade-in      | 150ms    | 2     |
| `transition-pixel-flash-out`    | Flash fade-out                | 150ms    | 2     |
| `transition-pixel-wipe-in`      | Right-to-left horizontal wipe | 200ms    | 4     |
| `transition-pixel-pixelate-in`  | Blur/scale dissolve           | 300ms    | 4     |
| `transition-pixel-glitch-in`    | Glitch entrance               | 200ms    | 5     |
| `animate-pixel-pulse`           | Stepped opacity pulse         | 1s       | 4     |

### Transition Selection by Scene Type

| From → To                                 | Recommended transition            | Rationale                                     |
| ----------------------------------------- | --------------------------------- | --------------------------------------------- |
| Any → Opening/Splash                      | `scanline-in`                     | Dramatic top-down reveal, like curtain rising |
| Exploration → Exploration (same location) | None (text just appears)          | Continuity                                    |
| Exploration → Exploration (new location)  | `wipe-in` or `scanline-in`        | Clear location change                         |
| Exploration → Combat                      | `flash-out` then `flash-in`       | Battle starts with a flash                    |
| Combat → Post-combat                      | `pixelate-in`                     | Dissolve back to calm                         |
| Any → Transition page                     | `scanline-out` then `scanline-in` | Screen wipe (classic RPG)                     |
| Any → Discovery overlay                   | No transition (instant, modal)    | Interrupts action                             |
| NPC Dialogue → Exploration                | `wipe-in` (right)                 | Dialogue "closes" like a panel                |

### React Implementation with AnimatePresence

Framer Motion's `AnimatePresence` with `mode="wait"` is the correct tool.
It ensures the exit animation completes before the enter animation begins:

```tsx
import { AnimatePresence, motion } from "framer-motion";

type TransitionVariant = "scanline" | "wipe" | "flash" | "none";

const TRANSITION_VARIANTS = {
  scanline: {
    initial: { clipPath: "polygon(0 0, 100% 0, 100% 0%, 0 0%)" },
    animate: { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)" },
    exit: { clipPath: "polygon(0 100%, 100% 100%, 100% 100%, 0 100%)" },
    transition: { duration: 0.2, ease: [0, 0, 0, 1] }, // stepped via CSS
  },
  wipe: {
    initial: { clipPath: "polygon(100% 0, 100% 0, 100% 100%, 100% 100%)" },
    animate: { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)" },
    exit: { clipPath: "polygon(0 0, 0 0, 0 100%, 0 100%)" },
    transition: { duration: 0.2 },
  },
  flash: {
    initial: { opacity: 0, filter: "brightness(3)" },
    animate: { opacity: 1, filter: "brightness(1)" },
    exit: { opacity: 0, filter: "brightness(3)" },
    transition: { duration: 0.15, ease: "steps(2)" },
  },
  none: {
    initial: {},
    animate: {},
    exit: {},
    transition: { duration: 0 },
  },
};

interface SceneTransitionProps {
  sceneKey: string;
  variant: TransitionVariant;
  children: React.ReactNode;
}

export function SceneTransition({ sceneKey, variant, children }: SceneTransitionProps) {
  const v = TRANSITION_VARIANTS[variant];
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={sceneKey}
        initial={v.initial}
        animate={v.animate}
        exit={v.exit}
        transition={v.transition}
        className="absolute inset-0"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
```

**Note:** The existing CSS keyframes use `clip-path` and `steps()` which are
pure CSS and do not require Framer Motion. For the scene image component
(not the whole page), using the CSS class approach is simpler and avoids
adding Framer Motion as a dependency if it's not already installed. For the
full page transition (which needs `AnimatePresence` to unmount the old page),
Framer Motion is appropriate.

**Check if Framer Motion is installed:**

```bash
# If not installed:
pnpm add framer-motion --filter @mythxengine/web
```

### The "Fade to Black" SNES Pattern

Many SNES JRPGs fade to black between scenes. Implementation:

```tsx
function FadeToBlack({ onComplete }: { onComplete: () => void }) {
  return (
    <motion.div
      className="fixed inset-0 bg-black z-50 pointer-events-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{
        duration: 0.8,
        times: [0, 0.3, 0.7, 1],
        ease: "steps(4)",
      }}
      onAnimationComplete={onComplete}
    />
  );
}
```

This overlay covers everything, the new scene loads underneath, and then the
black fades away.

### Multiplayer Sync

For multiplayer, transition timing must be broadcast. The GM-side triggers a
`PAGE_TRANSITION` event on the session channel. All clients receive it and
apply the same transition class/animation simultaneously.

```tsx
// On GM side: emit PAGE_TRANSITION event
// eventBus.emit(`session:${sessionId}`, {
//   type: 'PAGE_TRANSITION',
//   payload: { transitionType: 'scanline', newSceneType: 'combat' }
// });

// On client side: receive and apply
useEffect(() => {
  return subscribe(`session:${sessionId}`, (event) => {
    if (event.type === "PAGE_TRANSITION") {
      setTransition(event.payload.transitionType);
      setSceneType(event.payload.newSceneType);
    }
  });
}, [sessionId, subscribe]);
```

---

## 6. Graphic Novel Layout Patterns

### The Panel Grid Mental Model

Comics use panels as the fundamental unit of storytelling. The arrangement of
panels on a page creates rhythm:

- **Equal grid (3x2):** Uniform pace. Good for action sequences where each
  beat gets equal weight.
- **Splash panel:** One large panel dominates. Used for reveals, establishing
  shots, and climactic moments.
- **Tier arrangement:** Panels in horizontal rows, different widths within
  a row. Allows variation while maintaining reading direction.
- **Bleed panel:** Panel extends to edge of page, no gutter. Creates
  immersion, used for epic vistas.

### Application to Scene Layout

Each scene type maps to a panel arrangement:

**Exploration (horizontal tier):**

```
[character bar | scene image (wide) | action panel (narrow)]
```

The scene image is the "establishing shot panel." Wide, cinematic.

**Dialogue (portrait + text side-by-side):**

```
[NPC portrait (narrow) | dialogue text + responses (wide)]
```

Classic comic "talking heads" layout. Portrait left, text right.
In manga style, portrait is right, text left — consider both directions
depending on NPC alignment (ally vs. enemy).

**Combat (grid):**

```
[initiative bar — full width, thin tier]
[battle image (medium) | enemy status (narrow)]
[action panel — full width, medium tier]
[event feed — full width, narrow tier]
```

Four tiers, each with a clear function. Eyes move top-to-bottom.

**Discovery (splash):**

```
[item image — centered large, bleed to edges]
[discovery text — overlaid at bottom]
```

One dominant visual. All other chrome disappears.

### Text Boxes and Captions

Comics use three types of text containers:

1. **Captions** (narrative voice, third person) — rectangular, solid fill,
   positioned at top or bottom of panel. This maps to GM narration.
2. **Speech bubbles** (character dialogue) — rounded, tail pointing to speaker.
   This maps to NPC dialogue.
3. **Thought bubbles** (internal monologue) — cloud-shaped. Not applicable here.
4. **Sound effects** — large, stylized text in the panel space. Maps to combat
   outcomes ("CRITICAL!", "MISS!").

**CSS implementation for caption vs. speech bubble:**

```tsx
// GM Caption (top-positioned, sharp corners)
function GMCaption({ text }: { text: string }) {
  return (
    <div className="border-2 border-[var(--accent)] bg-[var(--surface)] p-3 mb-2">
      <p className="font-terminal text-sm">{text}</p>
    </div>
  );
}

// NPC Speech Bubble (rounded optional, tail effect with pseudo-element)
function SpeechBubble({ text, side = "left" }: { text: string; side?: "left" | "right" }) {
  return (
    <div
      className={cn(
        "relative border-2 border-[var(--primary)] bg-[var(--surface)] p-3",
        "before:content-[''] before:absolute before:w-3 before:h-3",
        "before:border-l-2 before:border-b-2 before:border-[var(--primary)]",
        "before:bg-[var(--surface)]",
        side === "left"
          ? "before:-left-3 before:top-3 before:rotate-45"
          : "before:-right-3 before:top-3 before:-rotate-45"
      )}
    >
      <p className="font-terminal text-sm">{text}</p>
    </div>
  );
}
```

### Gutters Between Panels

Comics use gutters (space between panels) as temporal separators. More
gutter = more time passed. Less gutter = immediate continuation.

For MythxEngine: use `gap` or `border` thickness to signal continuity.
Within a single scene, panels are flush or 4px apart (same moment). Between
scene types (exploration to combat), use an 8px or 16px visual separator.

### Reading Direction and Z-Pattern

Western reading direction: left-to-right, top-to-bottom. The eye enters
top-left, sweeps to top-right, returns to left, sweeps to bottom-right
(Z-pattern).

**Layout implications:**

- Character bar on LEFT — always entered first
- Scene image in CENTER — the main content, widest
- Action panel on RIGHT — destination after processing the scene
- Streaming text below scene image — read after establishing the setting
- Dice/events in right column — peripheral awareness, not primary focus

This matches the existing GameLoopView layout exactly, which is encouraging.

---

## 7. Putting It Together: The PageView Component

Based on all research, the recommended component architecture:

```
GamePageView
├── PageViewport (fixed-height scroll container)
│   ├── PageHistory (past pages, read-only)
│   │   └── ScenePage[] (typed: opening|exploration|dialogue|combat|discovery|transition)
│   └── LivePage (current streaming page, auto-scroll to bottom)
│       ├── SceneChrome (HUD bar, character bar, scene image — fixed, not scrolling)
│       └── NarrativeArea (streaming text + inline event cards)
│           ├── StreamingText (AI SDK text parts → typewriter effect for free)
│           └── InlineEventCards (DiceRollCard, AttackResultCard, etc.)
│
├── ActionPanel (floats over or below NarrativeArea when requestPartyActions fires)
│   └── Per-player action inputs
│
└── JumpToLiveButton (appears when user has scrolled into history)
```

### Data Model for a Page

```typescript
type SceneType = "opening" | "exploration" | "dialogue" | "combat" | "discovery" | "transition";

type TransitionType = "scanline" | "wipe" | "flash" | "pixelate" | "none";

interface ScenePage {
  id: string;
  sceneType: SceneType;
  transitionIn: TransitionType; // transition to apply when this page enters
  timestamp: number;
  // Scene chrome (shown in the fixed layout areas)
  locationImageUrl?: string;
  locationName?: string;
  npcPortrait?: { url: string; name: string; side: "left" | "right" };
  // Narrative content (shown in the scrolling text area)
  textSegments: TextSegment[];
  inlineEvents: InlineEvent[];
  // Interaction
  isLive: boolean; // false for history pages
  playerInputs?: PlayerInput[]; // recorded player actions for this page
}
```

### Multiplayer Page Sync

The "current live page" is determined by the host's game state. When the GM
triggers a scene transition (via `suggest_scene_cut` or by starting combat),
a `PAGE_TRANSITION` event broadcasts to all clients. Each client updates their
`livePage` pointer.

Players who are in history mode (browsing back) keep their scroll position
independently. The WebSocket sync only affects which page is "live." Past
pages are immutable from the client's perspective once sealed.

---

## 8. Implementation Priority

Based on complexity vs. impact:

**Phase 1 — Core infrastructure (high impact, medium complexity)**

1. Create `ScenePage` data model and typed constants
2. Refactor `NarrativeLog`/`NarrativeChat` into a `NarrativeArea` that renders
   inside a fixed-height viewport
3. Add scroll-lock with "Jump to Live" button
4. Wire scene image as a controlled prop (not parsed from messages)

**Phase 2 — Scene type layouts (high impact, higher complexity)** 5. Implement `ExplorationLayout` using existing `GameLoopView` structure 6. Implement `DialogueLayout` with portrait + speech bubble 7. Implement `CombatLayout` with all four tiers 8. Implement `OpeningLayout` for session starts and chapter breaks

**Phase 3 — Transitions and polish (medium impact, low-medium complexity)** 9. `SceneTransition` component using AnimatePresence + existing CSS keyframes 10. Fade-to-black overlay for dramatic scene changes 11. Multiplayer `PAGE_TRANSITION` event broadcast and sync 12. Paragraph-staggered reveal for history pages

**Phase 4 — History and virtualization (low urgency)** 13. `content-visibility: auto` on history pages 14. "Jump to Live" IntersectionObserver implementation 15. TanStack Virtual if sessions exceed ~150 pages

---

## 9. Key Findings Summary

| Area              | Finding                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| Visual novels     | Ren'Py's ADV/NVL split clarifies the model: NVL (accumulating text) for narrative, ADV (clear per scene) for dialogue |
| Ink               | Stream-as-document is the right mental model for history browsing                                                     |
| Twine             | Passage discreteness = scene type components with typed layouts                                                       |
| Text presentation | Streaming IS the typewriter effect; buffer paragraphs for staggered reveals                                           |
| Transitions       | All needed keyframes already exist in globals.css; need wiring with AnimatePresence                                   |
| Virtualization    | Not needed initially; `content-visibility: auto` is sufficient up to ~150 pages                                       |
| Comic panels      | Z-pattern reading direction matches existing layout; gutter = temporal separator                                      |
| Dialogue          | Ren'Py's name-box-above-textbox pattern; speech bubble tail for spatial speaker cue                                   |
| Combat            | Four-tier layout: initiative → scene/enemies → actions → dice feed                                                    |
| Multiplayer       | Only PAGE_TRANSITION event needs to be synced; history browsing is client-local                                       |
