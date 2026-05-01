# GlyphKit

> `@mythxengine/mythx-theme`

16-bit pixel-art design system for MythxEngine TTRPG applications. Provides dark-mode-first, genre-specific themes with authentic retro aesthetics.

## Installation

```bash
pnpm add @mythxengine/mythx-theme
```

Peer dependencies:

- `react` ^18.0.0 || ^19.0.0
- `react-dom` ^18.0.0 || ^19.0.0

## Quick Start

```tsx
import { ThemeProvider, themeRegistry, useTheme } from "@mythxengine/mythx-theme";

function App() {
  return (
    <ThemeProvider themes={themeRegistry} defaultTheme="kingdom-quest">
      <YourApp />
    </ThemeProvider>
  );
}

function YourApp() {
  const { theme, setTheme, themeId } = useTheme();

  return (
    <div>
      <h1 style={{ color: "var(--color-primary-500)" }}>{theme.displayName}</h1>
      <button onClick={() => setTheme("neon-terminal")}>Switch to Sci-Fi</button>
    </div>
  );
}
```

## Theme Presets

| ID              | Name          | Genre    | Primary Color        | Accent Color           |
| --------------- | ------------- | -------- | -------------------- | ---------------------- |
| `kingdom-quest` | Kingdom Quest | Fantasy  | Purple (#9686ab)     | Gold (#d4a72c)         |
| `neon-terminal` | Neon Terminal | Sci-Fi   | Cyan (#00d4ff)       | Magenta (#ff00ff)      |
| `alpha-complex` | Alpha Complex | Paranoia | Red (#cc0000)        | Yellow (#ffcc00)       |
| `shadow-realm`  | Shadow Realm  | Horror   | Crimson (#8b2942)    | Sickly Green (#4a8b2a) |
| `deep-dungeon`  | Deep Dungeon  | Dungeon  | Stone Gray (#4a4a58) | Torchlight (#e07020)   |

## API Reference

### ThemeProvider

Wraps your application and provides theme context.

```tsx
<ThemeProvider
  themes={themeRegistry} // Required: theme registry
  defaultTheme="kingdom-quest" // Optional: initial theme
  defaultColorScheme="dark" // Optional: "dark" | "light"
  storageKey="mythx-theme" // Optional: localStorage key
>
  {children}
</ThemeProvider>
```

### useTheme()

Hook to access and control the current theme.

```tsx
const {
  theme, // PixelThemeConfig - current theme config
  themeId, // ThemePresetId - current theme ID
  colorScheme, // "dark" | "light"
  setTheme, // (id: ThemePresetId) => void
  setColorScheme, // (scheme: ColorScheme) => void
  transition, // TransitionVariant
  setTransition, // (variant: TransitionVariant) => void
  isLoaded, // boolean - true after hydration
} = useTheme();
```

### ThemeSelector

Pre-built theme switcher component.

```tsx
<ThemeSelector />                    // Button grid
<ThemeSelector compact />            // Dropdown
<ThemeSelector showIcons={false} />  // No emoji icons
```

### ThemeToggle

Minimal button that cycles through themes.

```tsx
<ThemeToggle />
```

### CSS Variables

The theme system generates CSS custom properties automatically:

```css
/* Colors */
--color-primary-500: #9686ab;
--color-accent-500: #d4a72c;
--background-primary: #0a0a0c;
--foreground-primary: #f0f0f5;
--surface-primary: #16161e;

/* Pixel styling */
--grid-unit: 8px;
--border-thin: 1px;
--border-medium: 2px;
--border-thick: 4px;
--shadow-inset: inset 2px 2px 0 rgba(0, 0, 0, 0.5);
--shadow-raised: 2px 2px 0 rgba(0, 0, 0, 0.8);
--shadow-glow: 0 0 8px rgba(212, 167, 44, 0.5);

/* Typography */
--font-pixel: "Press Start 2P", monospace;
--font-terminal: "VT323", monospace;

/* Animation */
--timing-function: steps(4, end);
--duration-fast: 100ms;
--duration-normal: 200ms;
--duration-slow: 400ms;

/* Paranoia clearance levels */
--clearance-infrared: #1a1a1a;
--clearance-red: #cc0000;
--clearance-yellow: #ffcc00;
/* ... etc */
```

## Transition Animations

Retro-style transitions using `steps()` timing:

- `none` - No animation
- `scanline` - Horizontal line sweep
- `flash` - Bright flash effect
- `wipe-left` - Content slides from right
- `pixelate` - Blur/scale effect
- `glitch` - Screen tear with hue shift

```tsx
const { setTransition } = useTheme();
setTransition("glitch");
```

## Genre Effects

Themes can include visual effects via CSS classes:

- `.effect-scanlines` - CRT scanline overlay
- `.effect-crt` - Glowing text shadow
- `.effect-vignette` - Dark edges
- `.effect-glitch` - Jittery animation

Effects are automatically applied based on theme configuration.

## Customization

### Extend the Registry

```tsx
import { createRegistry, themeRegistry } from "@mythxengine/mythx-theme";

const customRegistry = createRegistry({
  "kingdom-quest": {
    ...themeRegistry["kingdom-quest"],
    colors: {
      ...themeRegistry["kingdom-quest"].colors,
      dark: {
        ...themeRegistry["kingdom-quest"].colors.dark,
        primary: { 500: "#ff0000" }, // Custom red
      },
    },
  },
});

<ThemeProvider themes={customRegistry}>
```

### CSS Generator

Generate stylesheets programmatically:

```tsx
import { generateFullStylesheet, generateCSSVariables } from "@mythxengine/mythx-theme";

// Full CSS string
const css = generateFullStylesheet(theme, "dark");

// Object for inline styles
const vars = generateCSSVariables(theme, "dark");
```

## Design Principles

1. **Dark mode first** - Light mode exists but is hidden in POC
2. **Pixel-perfect** - 8px grid, no anti-aliasing on fonts
3. **Steps-based animation** - All transitions use `steps()` timing
4. **Genre authenticity** - Each theme reflects its TTRPG genre
5. **Accessibility** - No strobing effects, sufficient contrast

## Motion Module

The `@mythxengine/mythx-theme/motion` subpackage provides Framer Motion integration with pixel-perfect, retro 16-bit style animations.

### Installation

Framer Motion is an optional peer dependency:

```bash
pnpm add framer-motion@^11.0.0
```

### Quick Start

```tsx
import { PixelMotion, PixelButton, pixelEasing } from "@mythxengine/mythx-theme/motion";

// Core wrapper for any element
<PixelMotion
  as="button"
  steps={4}              // Animation frames (2, 4, or 8)
  duration="fast"        // Speed preset
  pixelSnap={true}       // Integer positions only
  whileHover={{ y: -2 }}
  whileTap={{ y: 2 }}
>
  Press Start
</PixelMotion>

// Pre-built animated button
<PixelButton variant="pixel" onClick={handleClick}>
  Attack!
</PixelButton>
```

### Animation Timing

| Preset    | Steps | Duration | Use Case             |
| --------- | ----- | -------- | -------------------- |
| `instant` | 1     | 0ms      | Snaps                |
| `retro2`  | 2     | 100ms    | NES-style            |
| `retro4`  | 4     | 200ms    | SNES-style (default) |
| `retro8`  | 8     | 400ms    | Smoother retro       |

### Components

- **PixelMotion** - Core wrapper for any HTML element
- **PixelButton** - Animated button with press/hover effects
- **PixelCard** - Selection card with hover animations
- **PixelStatusBar** - Animated health/progress bars
- **PixelDialog** - Modal with slide/scale animations
- **PixelIcon** - Animated cursors (blink, bob, pulse)

### Hooks

- **usePixelAnimation** - Imperative animation control
- **usePixelSpring** - Spring physics with pixel snapping
- **useReducedMotion** - Accessibility: respects `prefers-reduced-motion`

### Genre Variants

Each theme has matching animation presets:

```tsx
import {
  chestOpenVariants, // Fantasy
  hologramVariants, // Sci-Fi
  computerEyeVariants, // Paranoia
  bloodDripVariants, // Horror
  torchGlowVariants, // Dungeon
} from "@mythxengine/mythx-theme/motion";
```

### Accessibility

All motion components respect `prefers-reduced-motion`:

- Animations skip instantly when reduced motion is preferred
- Status bars show static fills
- No strobing or rapid effects

## Development

```bash
# Build
pnpm build

# Type check (uses tsgo for fast checking)
pnpm tsgo --noEmit

# Watch mode
pnpm dev
```

## Storybook

View all themes and components in Storybook:

```bash
# From monorepo root
pnpm storybook
```

Stories available:

- Theme Showcase - All 5 themes side-by-side
- Color Palette - Full color scale visualization
- Genre Effects - Scanlines, CRT glow, etc.
- Fantasy Components - PixelWindow, StatBar
- Sci-Fi Components - TerminalWindow, HologramPanel
- Paranoia Components - ClearancePanel, FriendComputer
- **Motion/Overview** - Animation API documentation
- **Motion/PixelMotion** - Core wrapper component
- **Motion/Buttons** - Button press/hover animations
- **Motion/Cards** - Card selection animations
- **Motion/Dialogs** - Modal entry/exit animations
- **Motion/StatusBars** - Health/progress fill animations
- **Motion/Cursors** - Blink, bob, pulse cursors
- **Motion/Genre Variants** - Genre-specific animations

## License

MIT
