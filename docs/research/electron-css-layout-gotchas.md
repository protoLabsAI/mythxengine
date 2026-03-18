# Electron CSS Layout & Styling — Research Findings

**Date:** 2026-03-18
**Context:** MythxEngine desktop app (Electron + Vite + React + Tailwind CSS v4). This document covers actionable findings on viewport behavior, layout patterns, and platform quirks for styling Electron apps with web technologies.

---

## 1. Viewport and Layout: BrowserWindow vs. Browser Tab

### What is the same

Electron's BrowserWindow renderer process is a Chromium tab. It respects all standard CSS, the box model, Flexbox, Grid, custom properties, and media queries identically to Chrome. There is no special Electron rendering engine — whatever Chrome supports at that Chromium version, Electron supports.

### What is different

**No browser chrome overhead.** A standard browser tab has address bar, tab strip, and toolbar consuming vertical space. In Electron, none of that exists. `100vh` in Electron equals the full content area of the BrowserWindow, not a shrunk fraction of it. This is actually _better_ behavior than mobile browsers.

**Window frame vs. content size.** Electron's `BrowserWindow` `width`/`height` constructor options measure the _outer_ window frame by default, including the OS title bar. On macOS with `hiddenInset`, the effective content area is shorter than the window height by approximately 28px (the hidden title bar region). The `useContentSize: true` option changes this so the specified dimensions apply to the content area directly. MythxEngine does not currently use `useContentSize: true`, which means the `minWidth: 1024, minHeight: 768` constraints refer to the _outer_ window frame, so the actual CSS viewport is slightly smaller than 768px tall on macOS.

**Scrollbar handling.** Electron on macOS uses overlay scrollbars by default (they appear on hover and do not consume layout space), matching the macOS system behavior. On Windows with default settings, scrollbars are persistent and consume ~17px of layout width — the same as a standard Windows browser. There is a confirmed Electron bug (issue #41218, still open as of 2025) where `body::-webkit-scrollbar { display: none }` fails to hide body-level scrollbars. The workaround is `overflow: hidden` on both `html` and `body` instead of relying on the pseudo-element approach.

**`100vw` causes a horizontal scrollbar on Windows.** When a vertical scrollbar is present, `100vw` is wider than the actual content area (it does not account for the scrollbar gutter), pushing content off-screen and triggering a horizontal scrollbar. Use `width: 100%` on layout containers instead of `100vw`.

**Offscreen rendering edge case.** When Electron uses offscreen rendering mode (`offscreen: true` in `webPreferences`), the viewport/render buffer is sized to the full window dimensions rather than the content area. This affects canvas-based rendering. MythxEngine does not use offscreen rendering so this is not a concern.

### Findings specific to MythxEngine

The `index.html` sets `height: 100%` on `html` and `body`, and `height: 100%` on `#app`. This is correct for establishing a full-height root. However, `globals.css` sets `body { min-height: 100vh }` which overrides the `height: 100%` from the inline style. On modern Electron this is harmless, but it means `body` can grow taller than the viewport if content overflows. The `App.tsx` root div uses `min-h-screen` (Tailwind), which expands to `min-height: 100vh`. For a desktop app that should never scroll at the root level, this pattern is fine for content-driven routes but will not prevent overflow if routes do not constrain their own height.

---

## 2. Tailwind Breakpoints and Media Queries in Electron

### Core behavior

Tailwind's responsive prefixes (`sm:`, `md:`, `lg:`, `xl:`) compile to standard CSS `@media (min-width: ...)` rules. These work identically in Electron because they target viewport width, which in Electron equals the BrowserWindow content area width. Window resizing triggers media query re-evaluation in exactly the same way as resizing a browser window.

### Breakpoint thresholds vs. minimum window size

MythxEngine enforces `minWidth: 1024`, which means the window is always at least 1024px wide. Tailwind's default breakpoints:

| Prefix | Width (rem) | Width (px) |
| ------ | ----------- | ---------- |
| `sm:`  | 40rem       | 640px      |
| `md:`  | 48rem       | 768px      |
| `lg:`  | 64rem       | 1024px     |
| `xl:`  | 80rem       | 1280px     |
| `2xl:` | 96rem       | 1536px     |

With `minWidth: 1024`, the `sm:` and `md:` prefixes will _never_ apply in practice (the window cannot be narrower than `lg:`). Styles written with `sm:` or `md:` breakpoints are dead code in this configuration unless the Electron window size constraints change. Designs should be built mobile-last for MythxEngine, defaulting to desktop layout and only overriding at `xl:` or `2xl:` for larger windows.

### Tailwind v4 and content path configuration

Tailwind CSS v4 (which `globals.css` uses via `@import "tailwindcss"`) uses automatic content detection based on the Vite config's module graph. No `content` array is needed in a `tailwind.config.js`. This is confirmed to work correctly in Vite-based Electron apps.

### Container queries as a better alternative

For components that need to adapt based on their own size rather than the whole window width, Tailwind v3.2+ container queries (`@container`, `@sm:`, `@md:`) are a superior approach. In Electron, where the window can be freely resized, a sidebar panel that should reflow at 300px wide regardless of total window width benefits from container queries rather than media queries. Tailwind's blog note from v3.2 specifically called out that container queries were "ready for production" immediately in Electron apps since the Chromium version always has support. With Tailwind v4, container queries are built in.

---

## 3. Filling 100% of the BrowserWindow

### The reliable pattern

```css
/* In index.html inline style or a global reset — applied before React mounts */
html,
body {
  margin: 0;
  padding: 0;
  height: 100%;
  overflow: hidden; /* prevent root-level scrollbars */
}

#app {
  height: 100%;
  display: flex;
  flex-direction: column;
}
```

```tsx
/* App.tsx root wrapper */
<div className="h-full flex flex-col">{/* routes fill remaining height with flex-1 */}</div>
```

### What MythxEngine currently does

`index.html` sets `height: 100%` on `html`, `body`, and `#app` — correct. The inline style in `index.html` does not set `overflow: hidden`. `globals.css` overrides `body` with `min-height: 100vh`, and `App.tsx` wraps with `min-h-screen`. These use `min-height`, not `height`, so they allow content to grow beyond the viewport. For a desktop RPG app where the root should never scroll (routes manage their own scroll context), switching to `height: 100%` + `overflow: hidden` at the root level provides more predictable behavior.

### Common mistakes

1. **Using `height: 100vh` on `body` instead of `height: 100%`.** On platforms where a scrollbar is present, `100vh` may be 1-2px taller than the available space, creating a tiny overflow. `100%` always matches the parent exactly.
2. **Forgetting `margin: 0` on `body`.** Browsers have a default `margin: 8px` on body. Tailwind's preflight reset removes this, but without Tailwind loaded, the default body margin creates a gap.
3. **Not setting `overflow: hidden` on the root.** Content that overflows in child elements creates scrollbars at the `body` level. For game-style UIs, root overflow should be hidden.
4. **Using `100vw` for full-width containers.** On Windows with persistent scrollbars, this overflows by ~17px.

---

## 4. CSS Issues When Porting Next.js to Electron Vite SPA

### Server-side rendering artifacts disappear — for better and worse

Next.js renders HTML on the server with styles already applied. The browser paints with full styles on the first frame. In Electron with Vite, React boots client-side: the page is blank until the JS bundle executes and React mounts. This means:

- **FOUC (Flash of Unstyled Content)** is possible if CSS is loaded asynchronously or after React mounts.
- The `backgroundColor: "#0a0a0c"` in `BrowserWindow` config (MythxEngine already does this) is the correct fix — it sets the native window background color so there is no white flash before React paints.
- `show: false` + `win.once("ready-to-show", () => win.show())` (also already implemented) prevents showing a blank window during initialization.

### CSS-in-JS and styled-components

Any library that uses React context to inject styles (styled-components, Emotion, Stitches) requires a client-side provider tree. The SSR `ServerStyleSheet` pattern from Next.js has no equivalent in a pure client SPA. These libraries work fine in Electron, but Next.js-specific SSR style injection code must be removed.

### `next/image`, `next/font`, `next/link` internals

- `next/image` adds layout shift prevention via `aspect-ratio` and `object-fit`. Without it, images need explicit `width`/`height` or `aspect-ratio` set manually.
- `next/font` inlines Google Fonts via CSS variables at build time. In Electron, fonts must be loaded via standard `<link>` tags, `@font-face`, or bundled locally. MythxEngine uses pixel fonts ("Press Start 2P", "VT323") — these should be bundled locally in the Electron build rather than fetched from Google Fonts at runtime.
- `next/link` prefetching is irrelevant in a client SPA (react-router-dom handles routing).

### Absolute URL assumptions

Next.js API routes are served from the same origin. In MythxEngine's Electron app, the Express server is in-process but at `http://localhost:<port>`. Any `fetch("/api/...")` calls from the web app will fail in Electron because there is no Next.js server at the base path. All API calls must use the full URL from the `server:getUrl` IPC call, not relative paths. This is a correctness issue, not a CSS issue, but worth flagging as a common porting pitfall.

### Global styles leaking from Next.js layout

Next.js `layout.tsx` wraps all pages with shared styles (font loading, body classes, providers). In Electron with react-router-dom, there is no implicit layout file. Any global styles applied in `layout.tsx` must be replicated in the Vite entry point or `globals.css`.

---

## 5. macOS `hiddenInset` Titlebar — Implementation Details

### How `hiddenInset` works

```javascript
new BrowserWindow({
  titleBarStyle: "hiddenInset",
  trafficLightPosition: { x: 16, y: 16 }, // MythxEngine current values
});
```

`hiddenInset` hides the native OS title bar but keeps the traffic light buttons (close/minimize/maximize) visible and inset from the top-left. The buttons are overlaid on top of the web content area. The web content area starts at `y: 0` — the same top edge as the window. This means approximately the top 28-38px of your content is visually obscured by the traffic lights.

### CSS patterns for the traffic light zone

The traffic light buttons on macOS with `hiddenInset` are at approximately:

- X position: 16px from left (configured in MythxEngine)
- Y position: 16px from top (configured in MythxEngine)
- Height of button cluster: ~14px
- Full safe zone needed: ~44px from top (allows for the 16px y-offset + button height + comfortable padding)

**Pattern 1 — Draggable title bar region (recommended for MythxEngine):**

```css
.titlebar {
  height: 44px; /* or the HEADER_HEIGHT constant */
  -webkit-app-region: drag;
  /* Content here is draggable — no buttons, links, or inputs */
}

.titlebar button,
.titlebar a,
.titlebar input {
  -webkit-app-region: no-drag;
}
```

**Pattern 2 — Platform-conditional padding using JavaScript:**

```tsx
const isMac = navigator.platform.startsWith("Mac");
// OR better: expose via IPC from main process
// process.platform === "darwin"

<div style={{ paddingTop: isMac ? "44px" : "0px" }}>{/* content */}</div>;
```

**Pattern 3 — CSS environment variables (titleBarOverlay only):**

When `titleBarOverlay` is set (instead of just `hiddenInset`), Electron exposes CSS environment variables:

```css
.content {
  padding-top: env(titlebar-area-height, 44px);
  /* env(titlebar-area-x), env(titlebar-area-y), env(titlebar-area-width) */
}
```

These variables are only available when `titleBarOverlay` is configured in `BrowserWindow`. MythxEngine uses `hiddenInset` without `titleBarOverlay`, so these variables are **not available** in the current setup.

### DoltHub's production implementation (February 2025)

From their blog post, DoltHub uses `HEADER_HEIGHT = 50` and `MACOS_TRAFFIC_LIGHTS_HEIGHT = 14`, centering traffic lights at `y: HEADER_HEIGHT / 2 - 14 / 2 = 18`. They use `titleBarOverlay: { height: HEADER_HEIGHT }` alongside `titleBarStyle: "hiddenInset"`.

### What `-webkit-app-region: drag` breaks

- Buttons and links in a drag region are unclickable. Always add `-webkit-app-region: no-drag` to interactive children.
- Text selection is disabled inside drag regions.
- Chrome DevTools conflicts with drag regions — they appear to fail in development but work in production.
- Do not use drag regions on right-click context menu targets.

### Windows and Linux behavior

`titleBarStyle: "hiddenInset"` is macOS-only. On Windows/Linux, MythxEngine uses `titleBarStyle: "default"` (the OS native titlebar), so no padding is needed. The platform conditional in `main.ts` is correct.

---

## 6. DPI and Retina Scaling

### macOS — works correctly

On macOS, Electron handles Retina scaling automatically. `window.devicePixelRatio` is `2` on a Retina display and CSS pixels map correctly to physical pixels. The `image-rendering: pixelated` declaration in `globals.css` ensures pixel art does not get anti-aliased by the browser's scaling algorithm — this is important for the MythxEngine aesthetic and is correctly applied.

Font smoothing with `-webkit-font-smoothing: none` in `:root` also survives Retina scaling correctly — Chromium applies font smoothing after DPI scaling, so disabling it in CSS correctly affects the final rendered output.

### Windows — historically problematic, mostly resolved

Per-monitor DPI awareness was added to Electron via PR #8786 (merged April 2017, Chromium 57/58 era). Modern Electron (35.x uses Chromium 134) has had per-monitor DPI support for many years. The remaining known issues are:

- When dragging a window _between_ monitors with different DPI settings, `window.devicePixelRatio` may not update synchronously. The window is rescaled by Windows' DWM compositor briefly (can appear blurry) until the new DPI is applied.
- `setSize()` and `setPosition()` on Windows with non-100% scaling do not always behave as expected in pixel terms (they operate in logical pixels).

For MythxEngine, which uses CSS for all rendering (no canvas), Retina/DPI handling is automatic and requires no special code. The pixel font and `image-rendering: pixelated` approach works correctly at all DPI levels because Chromium handles the DPI scaling before applying the CSS.

### Canvas-specific guidance (future reference)

If canvas elements are added to MythxEngine (for particle effects, map rendering, etc.), DPI scaling requires explicit handling:

```typescript
const canvas = document.querySelector("canvas");
const dpr = window.devicePixelRatio || 1;
canvas.width = canvas.clientWidth * dpr;
canvas.height = canvas.clientHeight * dpr;
const ctx = canvas.getContext("2d");
ctx.scale(dpr, dpr);
```

Without this, canvas content appears blurry on Retina displays.

---

## 7. Game Viewport Constraints: CSS vs. Electron Window Constraints

### The two approaches

**Approach A — Electron window constraints.** Use `minWidth`, `maxWidth`, `minHeight`, `maxHeight` on `BrowserWindow` to restrict what sizes the user can drag the window to. Use `setAspectRatio()` to enforce a fixed ratio.

**Approach B — CSS viewport constraints.** Let the window be any size, but have the game UI scale or letterbox within the CSS layer.

### Electron's `setAspectRatio` — platform support

`setAspectRatio()` works natively on macOS. On Windows, it is partially broken — the community workaround is the `electron-aspect-ratio-browser-window` npm package, which hooks `Winuser.h` resize messages. On Linux, support varies by window manager. **For a cross-platform game with a fixed 4:3 ratio, relying solely on `setAspectRatio()` is not safe on Windows.**

### The CSS scaling approach (recommended for MythxEngine)

For a retro RPG UI designed at 1024x768, the CSS `transform: scale()` approach on a fixed-size inner container is the most robust cross-platform solution:

```tsx
function useGameViewportScale(targetWidth: number, targetHeight: number) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    function update() {
      const scaleX = window.innerWidth / targetWidth;
      const scaleY = window.innerHeight / targetHeight;
      setScale(Math.min(scaleX, scaleY)); // letterbox: use the smaller axis
    }
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [targetWidth, targetHeight]);

  return scale;
}

function GameViewport({ children }) {
  const scale = useGameViewportScale(1024, 768);

  return (
    // Outer container fills the window
    <div className="w-full h-full flex items-center justify-center bg-black overflow-hidden">
      {/* Inner container is fixed at design resolution, scaled up/down */}
      <div
        style={{
          width: 1024,
          height: 768,
          transform: `scale(${scale})`,
          transformOrigin: "center center",
        }}
      >
        {children}
      </div>
    </div>
  );
}
```

This produces letterboxing (black bars on the non-fitting axis) when the window aspect ratio differs from 4:3. No Electron APIs required, fully cross-platform.

### Letterbox vs. scale-to-fill vs. responsive

| Strategy                  | Description                                      | When to use                                     |
| ------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| **Letterbox (contain)**   | Scale uniformly, add bars on short axis          | Fixed game UI, pixel art, exact layout fidelity |
| **Scale-to-fill (cover)** | Scale uniformly, clip overflow on long axis      | Background images, cinematic views              |
| **Responsive**            | Let layout reflow at different sizes             | App-style UIs with flexible content             |
| **Fixed minimum**         | Set `minWidth/minHeight`, layout assumes minimum | Simple approach, wastes space on large monitors |

**For MythxEngine's retro RPG game view specifically:** letterbox is the correct choice. The 4:3 ratio is a deliberate aesthetic decision. Stretching to fill a 16:9 widescreen would break the pixel grid and distort the visual design. Letterboxing with a dark background matches how SNES/DOS-era games appeared on modern displays.

### The `electron-viewport` library

The `electron-viewport` npm package (github.com/AlienHoboken/electron-viewport) offers two modes:

1. CSS transform scaling — scales the window visually while the app believes it's still at the original dimensions.
2. Device emulation — uses Chromium's device emulation API to tell the app it's running at specified dimensions, then scales the actual window.

Device emulation mode is the most faithful to fixed-resolution design since JavaScript APIs (`window.innerWidth`, etc.) also return the emulated dimensions. However, it requires main process access to the `webContents.enableDeviceEmulation()` API and is more complex to wire up.

---

## 8. How Production Electron Apps Handle Layout

### VS Code

VS Code's workbench uses a pure TypeScript + HTML/CSS approach without any CSS framework. Key patterns:

- All layout components inherit from a `Part` base class managed by `IWorkbenchLayoutService`
- The root workbench element is `position: relative; width: 100%; height: 100%` — no viewport units
- Panels, sidebars, and editors use explicit `flex` layout with `flex: 1` on the main editor area
- Font sizes use `em` units relative to a configurable base, not `rem` or viewport units
- Custom scrollbars are implemented entirely in JavaScript+CSS rather than native scrollbars
- No responsive breakpoints — VS Code's layout assumes a desktop environment and adapts via drag-based panel resizing

### Discord

Discord uses a React-based SPA with CSS Modules. Key observations:

- The main layout is a three-column Flexbox: server list (fixed width), channel list (resizable), and content area (flex-1)
- The window is always assumed to be at a certain minimum width; there are no mobile breakpoints
- Discord uses `height: 100vh` on the root container rather than `height: 100%`, which on Windows with persistent scrollbars occasionally causes the right edge to clip under the scrollbar track

### Slack

Slack uses a hybrid approach with some content loaded remotely. Layout-wise it uses a similar three-column Flexbox to Discord. Slack was historically notable for performance issues with its layout reflow under heavy message load — primarily from frequent DOM insertions with auto-layout affecting the full flex chain.

### Common patterns across all three

1. **Root element fills 100% height via `height: 100%` cascading from `html/body`, not `100vh`.**
2. **Overflow is hidden at the root; each panel manages its own scroll context.**
3. **Flexbox (not Grid) for the main application shell.** Grid is used inside panels for complex two-dimensional content.
4. **No mobile breakpoints.** All three apps assume a minimum window width and build upward from there.
5. **Custom title bars on all platforms.** Each app implements its own drag region and window control buttons rather than relying on the OS title bar.

---

## 9. `dvh` / `svh` / `lvh` CSS Units in Electron

### Summary

In Electron, `dvh`, `svh`, and `lvh` all behave identically to `vh`. This is confirmed by the web.dev documentation on viewport units: "In browsers that don't have dynamic UA UI — such as Chrome on desktop — the size of the large, small, and dynamic viewports are the same."

Electron has no browser toolbar, address bar, or tab strip. There is no dynamic UI to expand or retract. Therefore:

- `100vh == 100dvh == 100svh == 100lvh` in Electron
- These units were invented to solve the mobile browser address bar problem, which does not exist in Electron

**You can safely use `dvh` in Electron** — it is supported in Chromium 108+, and Electron 35 uses Chromium 134. `dvh` will work and will behave exactly like `vh`.

### The scrollbar problem (applies to all viewport units)

The Smashing Magazine analysis confirms that _all_ viewport width units (`vw`, `dvw`, `svw`, `lvw`) cause the same horizontal scrollbar problem when a vertical scrollbar is present — they are all wider than the content area by the scrollbar width. The new units do not fix this. **Do not use any `*vw` variant for full-width layout containers. Use `width: 100%` instead.**

### Recommendation for MythxEngine

Current `globals.css` uses `min-height: 100vh` on `body`. This is safe in Electron. For the desktop-specific game view, switching to `height: 100dvh` is fine and signals intent clearly, but provides no practical difference from `100vh` in Electron. Stick with `100vh` for maximum clarity and zero surprise.

---

## 10. Fixed Viewport vs. Responsive: Recommendation for MythxEngine

### Analysis of the current setup

MythxEngine is not a pure game-only app. It has multiple routes:

- Home, Play, Chat, Worlds, Generate, ImageGen (app-style UI routes)
- SoloSession, WorldSession (the actual game play routes — retro RPG UI)

These different route types likely have different layout needs.

### Recommended approach: hybrid

**App-style routes (Home, Play, Chat, etc.):** Standard responsive layout filling 100% of the window. These are navigation and configuration screens where the retro aesthetic is applied but the layout should be flexible. Use standard Tailwind classes, `height: 100%`, and flex layouts.

**Game session routes (SoloSession, WorldSession):** These are where the "game viewport" constraint matters. Apply the CSS scale transform letterbox approach here, not globally:

```tsx
// Only in SoloSession.tsx and WorldSession.tsx
function GameSessionLayout({ children }) {
  const scale = useGameViewportScale(1024, 768);

  return (
    <div className="w-full h-full bg-black flex items-center justify-center overflow-hidden">
      <div
        className="relative"
        style={{
          width: 1024,
          height: 768,
          transform: `scale(${scale})`,
          transformOrigin: "center center",
          // Prevent transform from collapsing to 0 on tiny windows
          minWidth: 320,
          minHeight: 240,
        }}
      >
        {children}
      </div>
    </div>
  );
}
```

With `minWidth: 1024` on the BrowserWindow, the scale factor will always be ≥ 1 in width and ≥ `768/windowHeight` in height. At 1024x768 exactly, scale is 1.0 (pixel-perfect). At 1920x1080, scale is `min(1920/1024, 1080/768) = min(1.875, 1.406) = 1.406` — the game view scales up to 1440x1079 and letterboxes with a thin black bar on the sides.

### Why not `aspect-ratio` CSS property instead?

The CSS `aspect-ratio` property (e.g., `aspect-ratio: 4 / 3`) constrains an element's dimensions to a ratio but does not scale the _content_ inside it. It changes the element's size, which then reflowed content that might not be designed for that exact pixel size. For a pixel-perfect game UI designed at 1024x768, `transform: scale()` is correct because it scales the rendered content uniformly without reflowing it.

### Why not window-level constraints only?

Setting `maxWidth: 1024, maxHeight: 768` would cap the window at the design resolution, making the app look tiny on large monitors. Game players on 4K displays expect apps to fill or scale to their screen. Window constraints also cannot enforce an aspect ratio reliably on Windows without third-party libraries.

### The `electron-viewport` device emulation approach

For a game that relies heavily on `window.innerWidth`, `window.innerHeight`, or JS-based layout calculations, device emulation is more accurate than CSS scaling because all JavaScript dimension APIs report the emulated resolution. If MythxEngine's game session routes use JavaScript to position UI elements (rather than pure CSS), device emulation may be worth adding. For pure CSS/Tailwind layouts, CSS scaling is sufficient.

---

## MythxEngine-Specific Action Items

Issues found in the current codebase, ranked by severity:

### High priority

1. **macOS title bar safe zone is not handled in CSS.** `trafficLightPosition: { x: 16, y: 16 }` places traffic lights 16px from the top-left. The top ~44px of the window content is obscured on macOS. No CSS padding or `-webkit-app-region: drag` region is defined in the current app shell. Any content or navigation in the top-left ~150x44px area on macOS will be covered by traffic light buttons and unclickable. Add a platform-aware top padding or a draggable titlebar strip.

2. **Font loading in production.** `globals.css` references `--font-pixel: "Press Start 2P"` and `--font-terminal: "VT323"`, but these are Google Fonts. In a packaged Electron app without internet access, these fonts will fail to load silently and fall back to `monospace`. Bundle these fonts locally in the `public/` directory and use `@font-face` declarations in `globals.css`.

### Medium priority

3. **`min-height: 100vh` on body allows root-level scrollbars.** For a game-first desktop app, `height: 100%; overflow: hidden` on the root elements is more appropriate. The current setup lets route content create a scrollbar on the window root, which is not desired for game session routes.

4. **`100vw` risk on Windows.** If any component in the codebase uses `w-screen` (Tailwind's `width: 100vw`), it will cause horizontal scroll on Windows when a vertical scrollbar is present. Audit for `w-screen` usage.

5. **`md:` and `sm:` Tailwind classes are effectively dead.** With `minWidth: 1024`, the window is always at `lg:` or wider. Styles using `sm:` or `md:` prefixes will never activate. Not a bug, but wasted stylesheet bytes and potential source of confusion.

### Low priority

6. **`useContentSize` not set.** `minWidth: 1024, minHeight: 768` constrains the _outer_ window frame. The actual CSS content area on macOS is smaller by the window chrome. Consider adding `useContentSize: true` to `BrowserWindow` options so constraints apply to the content area directly.

7. **Setup window lacks `titleBarStyle`.** `createSetupWindow()` uses the default OS title bar. This gives the setup screen a different look (native title bar) compared to the main app (hidden inset). Consider adding `titleBarStyle: "hiddenInset"` to the setup window for visual consistency on macOS.

---

## Key References

- [Electron Custom Title Bar docs](https://www.electronjs.org/docs/latest/tutorial/custom-title-bar)
- [DoltHub: Building a Custom Title Bar in Electron (Feb 2025)](https://www.dolthub.com/blog/2025-02-11-building-a-custom-title-bar-in-electron/)
- [web.dev: Large, Small, and Dynamic Viewport Units](https://web.dev/blog/viewport-units)
- [Smashing Magazine: New CSS Viewport Units Don't Solve the Scrollbar Problem (Dec 2023)](https://www.smashingmagazine.com/2023/12/new-css-viewport-units-not-solve-classic-scrollbar-problem/)
- [electron-viewport (CSS scale / device emulation)](https://github.com/AlienHoboken/electron-viewport)
- [electron-aspect-ratio-browser-window (Windows setAspectRatio fix)](https://github.com/antonfisher/electron-aspect-ratio-browser-window)
- [Electron issue #41218: body scrollbar cannot be hidden with webkit-scrollbar](https://github.com/electron/electron/issues/41218)
- [Tailwind CSS v3.2: Container Queries](https://tailwindcss.com/blog/tailwindcss-v3-2)
- [Can I Use: Small/Large/Dynamic viewport units](https://caniuse.com/viewport-unit-variants)
