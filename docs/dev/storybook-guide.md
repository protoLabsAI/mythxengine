# Storybook Development Guide

Guide for developing and testing MythxEngine components in Storybook.

## Running Storybook

```bash
# From monorepo root
pnpm storybook
```

Opens at http://localhost:6006

## Configuration

### Main Config (`.storybook/main.ts`)

```typescript
const config: StorybookConfig = {
  stories: [
    "../stories/**/*.mdx",
    "../stories/**/*.stories.@(js|jsx|mjs|ts|tsx)",
  ],
  addons: [getAbsolutePath("@storybook/addon-docs")],
  framework: getAbsolutePath("@storybook/react-vite"),
  staticDirs: ["../apps/web/public"],
  // ...
};
```

Key points:
- Uses `@storybook/react-vite` (not nextjs-vite due to Next 15.5 incompatibility)
- Aliases `@rpg-mcp/mythx-theme` to source for hot reload
- React deduped via Vite alias to avoid hooks errors

### Preview Config (`.storybook/preview.tsx`)

Provides:
- Theme decorator wrapping all stories
- Theme selector in toolbar
- Dark background default

### Theme Decorator (`withTheme.tsx`)

Wraps stories with `ThemeProvider` and handles:
- Theme switching via Storybook globals
- CSS variable injection
- Font loading
- Effect class application

## Story Organization

```
stories/
├── storybook.css           # Global styles
├── Introduction.mdx        # Welcome page
├── Theme/
│   ├── ThemeShowcase.stories.tsx   # All themes comparison
│   ├── ColorPalette.stories.tsx    # Color scales
│   └── GenreEffects.stories.tsx    # Effects demo
├── Components/
│   └── Button.stories.tsx
├── Fantasy/
│   ├── PixelWindow.stories.tsx
│   └── StatBar.stories.tsx
├── SciFi/
│   ├── TerminalWindow.stories.tsx
│   └── HologramPanel.stories.tsx
└── Paranoia/
    ├── ClearancePanel.stories.tsx
    └── FriendComputer.stories.tsx
```

## Writing Stories

### Basic Story

```tsx
import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "@/components/ui/button";

const meta: Meta<typeof Button> = {
  title: "Components/Button",
  component: Button,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "outline", "ghost"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof Button>;

export const Default: Story = {
  args: {
    children: "Click Me",
  },
};

export const Outline: Story = {
  args: {
    variant: "outline",
    children: "Outline Button",
  },
};
```

### Theme-Aware Story

```tsx
import { useTheme } from "@rpg-mcp/mythx-theme";

function ThemedComponent() {
  const { theme, themeId } = useTheme();
  return (
    <div style={{ color: 'var(--color-primary-500)' }}>
      Current theme: {theme.displayName}
    </div>
  );
}

export const WithTheme: Story = {
  render: () => <ThemedComponent />,
};
```

### All-Themes Comparison

```tsx
import { themeRegistry, ThemeProvider } from "@rpg-mcp/mythx-theme";

export const AllThemes: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      {Object.entries(themeRegistry).map(([id, theme]) => (
        <ThemeProvider key={id} themes={themeRegistry} defaultTheme={id as any}>
          <div className="p-4 bg-[var(--surface-primary)]">
            <h3>{theme.displayName}</h3>
            <MyComponent />
          </div>
        </ThemeProvider>
      ))}
    </div>
  ),
};
```

## Styling in Storybook

### CSS Imports

`stories/storybook.css` imports the app globals:

```css
@import "../apps/web/src/app/globals.css";
```

This brings in Tailwind and theme variables.

### Using Theme Variables

```tsx
// Inline styles
<div style={{
  backgroundColor: 'var(--surface-primary)',
  color: 'var(--foreground-primary)',
  border: 'var(--border-medium) solid var(--color-primary-500)',
}}>

// Tailwind arbitrary values
<div className="bg-[var(--surface-primary)] text-[var(--foreground-primary)]">

// Effect classes
<div className="effect-scanlines relative">
```

## Theme Toolbar

The theme selector appears in the Storybook toolbar:

1. Click the paintbrush icon
2. Select from:
   - Kingdom Quest (Fantasy)
   - Neon Terminal (Sci-Fi)
   - Alpha Complex (Paranoia)
   - Shadow Realm (Horror)
   - Deep Dungeon (Crawl)

Stories automatically re-render with new theme.

## Debugging

### Theme Not Applying

Check that:
1. Story is wrapped by decorator (check `preview.tsx`)
2. CSS variables exist: `getComputedStyle(document.documentElement)`
3. No CSS specificity conflicts

### Fonts Not Loading

Fonts load from Google Fonts in `storybook.css`:

```css
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap');
```

### Hot Reload Not Working

If theme changes don't reflect:
1. Check Vite alias in `main.ts`
2. Rebuild mythx-theme: `pnpm --filter @rpg-mcp/mythx-theme build`
3. Restart Storybook

## Testing Checklist

For each component, verify in Storybook:

- [ ] Renders in all 5 themes
- [ ] Colors use CSS variables (not hardcoded)
- [ ] Spacing aligns to 8px grid
- [ ] Pixel font renders without anti-aliasing
- [ ] Shadows use `--shadow-*` variables
- [ ] Hover/focus states visible
- [ ] No accessibility warnings in Storybook
- [ ] Effects (scanlines, etc.) display correctly where applicable

## Adding New Story Categories

1. Create folder in `stories/`
2. Add stories following naming convention: `*.stories.tsx`
3. Update story title hierarchy: `"Category/Component"`

```tsx
const meta: Meta = {
  title: "NewCategory/MyComponent",  // Creates sidebar entry
};
```
