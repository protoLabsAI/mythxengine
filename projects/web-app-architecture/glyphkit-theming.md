# GlyphKit Design System Requirements

Design system requirements and patterns for MythxEngine components.

## Overview

All components MUST follow the mythx-theme design system, a pixel-art inspired system with whitelabel theming support for 5 genre themes.

---

## ThemeProvider Setup

```tsx
// apps/web/src/app/providers.tsx
import { ThemeProvider, themeRegistry } from "@mythxengine/mythx-theme";

export function RootProviders({ children }) {
  return (
    <ThemeProvider
      themes={themeRegistry}
      defaultTheme="kingdom-quest" // Fantasy default
      defaultColorScheme="dark"
    >
      {children}
    </ThemeProvider>
  );
}
```

---

## 5 Genre Themes

| Theme         | Genre    | Border Style     | Animation      | Special          |
| ------------- | -------- | ---------------- | -------------- | ---------------- |
| Kingdom Quest | fantasy  | ornate (double)  | 4-frame        | -                |
| Neon Terminal | scifi    | tech (cyan glow) | 4-frame fast   | scanlines, CRT   |
| Alpha Complex | paranoia | clinical         | 2-frame choppy | clearance levels |
| Shadow Realm  | horror   | gothic (heavy)   | 4-frame slow   | vignette         |
| Deep Dungeon  | dungeon  | stone (textured) | 4-frame        | torchlight       |

---

## Theme-Aware Component Patterns

### 1. Use CSS Variables (Preferred)

```tsx
// Colors
className = "bg-[var(--color-primary-500)] text-[var(--foreground-primary)]";
className = "border-[var(--color-accent-500)]";

// Typography
className = "font-[var(--font-pixel)]"; // Pixel headers
className = "font-[var(--font-body)]"; // Body text

// Spacing (8px grid)
className = "p-[calc(var(--grid-unit)*2)]"; // 16px
```

### 2. Pixel-Perfect Rendering

```tsx
// Animations use step timing
<PixelMotion
  steps={4}           // steps(4, end) for SNES feel
  duration="normal"   // Uses theme's --duration-normal
  whileHover={{ y: -2 }}
>

// No blurred shadows except glow effects
style={{ boxShadow: "var(--shadow-raised)" }}
```

### 3. Genre-Specific Logic

```tsx
const { theme } = useTheme();

// Paranoia clearance levels
if (theme.genre === "paranoia") {
  const clearanceColor = theme.clearanceLevels[userClearance];
}

// Horror vignette effect
if (theme.effects?.includes("vignette")) {
  // Add overlay
}
```

### 4. Genre Motion Variants

```tsx
import {
  computerEyeVariants, // Paranoia
  sparkleVariants, // Fantasy
  hologramVariants, // Sci-Fi
  bloodDripVariants, // Horror
  torchGlowVariants, // Dungeon
} from "@mythxengine/mythx-theme/motion";
```

---

## Key CSS Variables

### Colors

```css
/* Primary palette */
--color-primary-500
--color-primary-600
--color-primary-700

/* Accent */
--color-accent-500

/* Foreground */
--foreground-primary
--foreground-secondary
--foreground-muted

/* Background */
--background-primary
--background-secondary
--background-elevated

/* Semantic */
--color-success
--color-warning
--color-error
--color-info
```

### Typography

```css
--font-pixel     /* Pixel art headers */
--font-body      /* Body text */
--font-mono      /* Code/stats */
```

### Spacing

```css
--grid-unit      /* 8px base unit */
```

### Animation

```css
--duration-fast      /* 100ms */
--duration-normal    /* 200ms */
--duration-slow      /* 400ms */
--easing-default     /* steps(4, end) */
```

### Shadows

```css
--shadow-raised      /* Elevated elements */
--shadow-pressed     /* Pressed buttons */
--shadow-glow        /* Glow effects */
```

---

## PixelMotion Component

Base animation wrapper with step-based timing:

```tsx
import { PixelMotion } from "@mythxengine/mythx-theme/motion";

// Basic usage
<PixelMotion
  initial={{ opacity: 0, y: 8 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.2 }}
>
  <Content />
</PixelMotion>

// With step timing
<PixelMotion
  steps={4}  // steps(4, end) for SNES feel
  whileHover={{ y: -2 }}
  whileTap={{ scale: 0.95 }}
>
  <Button />
</PixelMotion>
```

**Note:** PixelMotion does NOT have `animation` or `intensity` props. Use Framer Motion's `initial`, `animate`, and `transition` props.

---

## PixelButton Variants

```tsx
import { PixelButton } from "@mythxengine/mythx-theme";

// Valid variants: "default" | "pixel" | "neon" | "ghost" | "icon"
<PixelButton variant="pixel">Primary Action</PixelButton>
<PixelButton variant="ghost">Secondary</PixelButton>
<PixelButton variant="neon">Sci-Fi Style</PixelButton>

// Size via className (no size prop)
<PixelButton variant="pixel" className="px-3 py-1.5 text-sm">
  Small Button
</PixelButton>
```

---

## Component Checklist

When building/updating components:

- [ ] Use CSS variables for colors (no hardcoded hex)
- [ ] Use `var(--font-pixel)` for headers
- [ ] Use 8px grid spacing (`var(--grid-unit)`)
- [ ] Use `PixelMotion` for animations
- [ ] Check `theme.genre` for genre-specific UI
- [ ] Respect `prefers-reduced-motion` via `useReducedMotion()`
- [ ] Test with all 5 themes

---

## Common Patterns

### Outcome Badge Colors

```tsx
const OUTCOME_COLORS = {
  critical_success: {
    bg: "bg-[var(--color-success)]/20",
    text: "text-[var(--color-success)]",
    border: "border-[var(--color-success)]/50",
  },
  success: {
    bg: "bg-green-500/10",
    text: "text-green-400",
    border: "border-green-500/30",
  },
  partial: {
    bg: "bg-amber-500/10",
    text: "text-amber-400",
    border: "border-amber-500/30",
  },
  failure: {
    bg: "bg-red-500/10",
    text: "text-red-400",
    border: "border-red-500/30",
  },
  critical_failure: {
    bg: "bg-[var(--color-error)]/20",
    text: "text-[var(--color-error)]",
    border: "border-[var(--color-error)]/50",
  },
};
```

### Position Colors

```tsx
const POSITION_COLORS = {
  controlled: "text-blue-400",
  risky: "text-amber-400",
  desperate: "text-red-400",
};
```

### Stress Bar Segments

```tsx
// 9-segment FitD-style tracker
const segments = Array.from({ length: 9 }, (_, i) => {
  const isFilled = i < current;
  const isTrauma = i >= 9 - traumaCount;

  return {
    className: cn(
      "w-3 h-6 border transition-colors",
      isFilled && "bg-[var(--color-warning)]",
      isTrauma && "bg-[var(--color-error)]/50",
      !isFilled && !isTrauma && "bg-transparent"
    ),
  };
});
```

---

## Accessibility

### Reduced Motion

```tsx
import { useReducedMotion } from "@mythxengine/mythx-theme/motion";

function AnimatedComponent() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <PixelMotion
      animate={{ opacity: 1, y: shouldReduceMotion ? 0 : -8 }}
      transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
    >
      <Content />
    </PixelMotion>
  );
}
```

### Focus States

```tsx
// Use theme's focus ring
className =
  "focus-visible:ring-2 focus-visible:ring-[var(--color-accent-500)] focus-visible:ring-offset-2";
```

---

## Reference Files

| File                                                         | Purpose                                 |
| ------------------------------------------------------------ | --------------------------------------- |
| `packages/mythx-theme/src/motion/core/PixelMotion.tsx`       | Base animation wrapper                  |
| `packages/mythx-theme/src/motion/core/pixel-easing.ts`       | Easing presets (retro2, retro4, retro8) |
| `packages/mythx-theme/src/motion/components/PixelButton.tsx` | Button variants pattern                 |
| `packages/mythx-theme/src/motion/hooks/useReducedMotion.ts`  | Accessibility check                     |
| `packages/mythx-theme/src/provider/ThemeProvider.tsx`        | Theme context                           |
