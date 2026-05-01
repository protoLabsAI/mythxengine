# GlyphKit Design System

> Package: `@mythxengine/mythx-theme`

Developer documentation for the 16-bit pixel-art theming system.

## Overview

GlyphKit is a whitelabel theming pipeline for MythxEngine TTRPG applications. It supports multiple genres (fantasy, sci-fi, horror, etc.) with authentic retro aesthetics.

## Architecture

```
packages/mythx-theme/
├── src/
│   ├── index.ts              # Main exports
│   ├── config/               # Type definitions and tokens
│   │   ├── theme-config.ts   # PixelThemeConfig schema (Zod)
│   │   ├── color-scales.ts   # Genre-specific color palettes
│   │   └── pixel-tokens.ts   # Spacing, borders, shadows
│   ├── generator/            # CSS generation
│   │   ├── css-generator.ts  # Theme to CSS conversion
│   │   └── color-converter.ts # hex/rgb utilities
│   ├── provider/             # React context
│   │   └── ThemeProvider.tsx # Theme context provider
│   ├── registry/             # Theme storage
│   │   ├── theme-registry.ts # Registry utilities
│   │   └── presets/          # 5 built-in themes
│   ├── transitions/          # Retro animations
│   │   └── pixel-transitions.ts
│   └── components/           # UI components
│       └── ThemeSelector.tsx
```

## Core Concepts

### PixelThemeConfig

The central type that defines a complete theme:

```typescript
interface PixelThemeConfig {
  name: string; // "kingdom-quest"
  displayName: string; // "Kingdom Quest"
  genre: Genre; // "fantasy" | "scifi" | "paranoia" | "horror" | "dungeon"
  colors: {
    dark: ColorSchemeColors; // Required
    light?: ColorSchemeColors; // Optional
  };
  pixel: PixelConfig;
  typography?: TypographyConfig;
  animation?: AnimationConfig;
  clearanceLevels?: ClearanceLevels; // Paranoia-specific
}
```

### Color Scales

Colors use a 50-950 shade scale (like Tailwind):

```typescript
interface ColorScale {
  50?: string; // Lightest
  100?: string;
  // ...
  500: string; // Primary shade (required)
  // ...
  950?: string; // Darkest
}
```

Genre palettes are defined in `color-scales.ts`:

- `fantasyColors` - Purple/gold
- `scifiColors` - Cyan/magenta
- `paranoiaColors` - Red/yellow
- `horrorColors` - Crimson/green
- `dungeonColors` - Gray/orange

### Pixel Configuration

```typescript
interface PixelConfig {
  gridUnit: 8 | 16; // Base spacing unit
  borderWidth: {
    thin: number; // 1
    medium: number; // 2
    thick: number; // 4
  };
  shadows: {
    inset?: string; // Pressed button effect
    raised?: string; // Elevated element
    glow?: string; // Highlight/focus
  };
  effects: PixelEffect[]; // ["scanlines", "crt-glow", etc.]
  borderStyle: BorderStyle; // "ornate" | "tech" | "clinical" | etc.
}
```

### Effects

Visual effects applied via CSS classes:

| Effect      | CSS Class           | Description          |
| ----------- | ------------------- | -------------------- |
| `scanlines` | `.effect-scanlines` | CRT horizontal lines |
| `crt-glow`  | `.effect-crt`       | Glowing text shadow  |
| `vignette`  | `.effect-vignette`  | Dark edges           |
| `glitch`    | `.effect-glitch`    | Jittery movement     |

Effects are automatically applied to `:root` based on theme config.

## CSS Variable System

### Generation Flow

1. Theme config loaded from registry
2. `generateCSSVariables()` converts config to CSS vars
3. Provider applies vars to `document.documentElement`
4. Components use `var(--property-name)` in styles

### Variable Naming Convention

```css
/* Colors */
--color-{role}-{shade}       /* --color-primary-500 */
--background-{level}         /* --background-primary */
--foreground-{level}         /* --foreground-muted */
--surface-{level}            /* --surface-elevated */
--clearance-{level}          /* --clearance-red (Paranoia) */

/* Spacing/Sizing */
--grid-unit                  /* 8px */
--border-{size}              /* --border-thin */
--shadow-{type}              /* --shadow-raised */

/* Typography */
--font-{family}              /* --font-pixel */
--text-{size}                /* --text-sm */

/* Animation */
--timing-function            /* steps(4, end) */
--duration-{speed}           /* --duration-fast */

/* Metadata */
--theme-name                 /* "kingdom-quest" */
--theme-genre                /* "fantasy" */
```

## Creating a New Theme

### 1. Define Color Scale

```typescript
// In color-scales.ts
export const myColors: GenreColorPalette = {
  primary: {
    50: "#f0f0ff",
    500: "#5555ff", // Required
    900: "#101040",
  },
  accent: { 500: "#ffaa00" },
  secondary: { 500: "#888888" },
  success: { 500: "#00ff00" },
  error: { 500: "#ff0000" },
};
```

### 2. Create Theme Preset

```typescript
// In registry/presets/my-theme.theme.ts
import type { PixelThemeConfig } from "../../config/theme-config.js";
import { myColors } from "../../config/color-scales.js";

export const myTheme: PixelThemeConfig = {
  name: "my-theme",
  displayName: "My Theme",
  genre: "fantasy",
  colors: {
    dark: {
      primary: myColors.primary,
      accent: myColors.accent,
      secondary: myColors.secondary,
      success: myColors.success,
      error: myColors.error,
      background: {
        primary: "#0a0a0c",
        secondary: "#12121a",
        tertiary: "#1a1a24",
      },
      foreground: {
        primary: "#f0f0f5",
        secondary: "#c0c0d0",
        muted: "#808090",
      },
      surface: {
        primary: "#16161e",
        elevated: "#1e1e28",
        overlay: "rgba(10, 10, 12, 0.9)",
      },
    },
  },
  pixel: {
    gridUnit: 8,
    borderWidth: { thin: 1, medium: 2, thick: 4 },
    shadows: {
      inset: "inset 2px 2px 0 rgba(0, 0, 0, 0.5)",
      raised: "2px 2px 0 rgba(0, 0, 0, 0.8)",
      glow: "0 0 8px rgba(85, 85, 255, 0.5)",
    },
    effects: ["none"],
    borderStyle: "simple",
  },
  typography: {
    fontFamily: {
      pixel: ["Press Start 2P", "monospace"],
    },
  },
  animation: {
    timingFunction: "steps(4, end)",
    duration: { fast: "100ms", normal: "200ms", slow: "400ms" },
    transition: "flash",
  },
  clearanceLevels: undefined,
};
```

### 3. Register Theme

```typescript
// In registry/theme-registry.ts
import { myTheme } from "./presets/my-theme.theme.js";

export const themeRegistry = {
  // ... existing themes
  "my-theme": myTheme,
};
```

### 4. Update Type Definitions

```typescript
// In config/theme-config.ts
export const ThemePresetIdSchema = z.enum([
  // ... existing
  "my-theme",
]);
```

## Transition System

### Available Transitions

| Variant     | Description      | Duration | Steps |
| ----------- | ---------------- | -------- | ----- |
| `none`      | No animation     | 0ms      | -     |
| `scanline`  | Horizontal sweep | 200ms    | 4     |
| `flash`     | Bright flash     | 150ms    | 2     |
| `wipe-left` | Slide from right | 200ms    | 4     |
| `pixelate`  | Blur/scale       | 300ms    | 4     |
| `glitch`    | Screen tear      | 200ms    | 5     |

### Using Transitions

```tsx
// Via hook
const { setTransition } = useTheme();
setTransition("glitch");

// Via CSS classes
<div className="transition-pixel-scanline-in">Content</div>;
```

### Keyframe CSS

```css
/* All transitions use steps() for retro feel */
@keyframes scanline-in {
  0% {
    clip-path: polygon(0 0, 100% 0, 100% 0%, 0 0%);
  }
  25% {
    clip-path: polygon(0 0, 100% 0, 100% 25%, 0 25%);
  }
  50% {
    clip-path: polygon(0 0, 100% 0, 100% 50%, 0 50%);
  }
  75% {
    clip-path: polygon(0 0, 100% 0, 100% 75%, 0 75%);
  }
  100% {
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
  }
}
```

## Storybook Integration

### Theme Decorator

The Storybook decorator (`withTheme.tsx`) provides:

- Theme context wrapping
- Theme selector in toolbar
- CSS variable injection
- Font loading

### Writing Stories

```tsx
// stories/MyComponent.stories.tsx
import type { Meta, StoryObj } from "@storybook/react";
import { MyComponent } from "../components/MyComponent";

const meta: Meta<typeof MyComponent> = {
  title: "Components/MyComponent",
  component: MyComponent,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof MyComponent>;

export const Default: Story = {
  args: {
    label: "Click me",
  },
};

export const AllThemes: Story = {
  render: () => (
    <div className="theme-showcase">{/* Component renders in each theme via decorator */}</div>
  ),
};
```

## Best Practices

### Color Usage

```tsx
// Good - uses CSS variables
<div style={{ color: 'var(--color-primary-500)' }}>

// Good - Tailwind arbitrary values
<div className="bg-[var(--surface-primary)]">

// Bad - hardcoded colors
<div style={{ color: '#9686ab' }}>
```

### Spacing

```tsx
// Good - grid-aligned
<div style={{ padding: 'calc(var(--grid-unit) * 2)' }}> {/* 16px */}

// Good - Tailwind with grid unit
<div className="p-4"> {/* matches --grid-unit */}

// Bad - arbitrary pixels
<div style={{ padding: '13px' }}>
```

### Fonts

```tsx
// Good - variable reference
<span className="font-[var(--font-pixel)]">

// Good - semantic class
<span className="font-pixel">

// Bad - direct font name
<span style={{ fontFamily: 'Press Start 2P' }}>
```

### Animations

```tsx
// Good - steps timing
animation: my-anim 200ms steps(4, end);

// Bad - smooth easing
animation: my-anim 200ms ease-in-out;
```

## Debugging

### Inspect Theme Variables

```javascript
// In browser console
getComputedStyle(document.documentElement).getPropertyValue("--color-primary-500");
```

### Check Active Theme

```javascript
document.documentElement.dataset.theme; // "kingdom-quest"
document.documentElement.dataset.genre; // "fantasy"
```

### Force Theme

```javascript
// For testing
document.documentElement.setAttribute("data-theme", "neon-terminal");
```

## Performance

- CSS variables are applied once to `:root`
- Theme switching is instant (no re-render cascade)
- Fonts loaded via Google Fonts (consider self-hosting for production)
- Effects use `pointer-events: none` to avoid interaction blocking
