# MythxEngine Developer Documentation

Documentation for developers working on the MythxEngine TTRPG platform.

## Contents

### GlyphKit Design System

- **[GlyphKit Design System Guide](./design-system.md)** - Architecture, APIs, and creating themes
- **[Theme Tokens Reference](./theme-tokens.md)** - CSS variables and design tokens
- **[Storybook Guide](./storybook-guide.md)** - Component development and testing

### Package Documentation

- **[@rpg-mcp/mythx-theme](../../packages/mythx-theme/README.md)** - Theme package README

## Quick Links

### Development Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run Storybook
pnpm storybook

# Build mythx-theme only
pnpm --filter @rpg-mcp/mythx-theme build
```

### Key Files

| File | Purpose |
|------|---------|
| `packages/mythx-theme/src/config/theme-config.ts` | Core types and Zod schemas |
| `packages/mythx-theme/src/registry/presets/` | 5 built-in theme presets |
| `packages/mythx-theme/src/provider/ThemeProvider.tsx` | React context provider |
| `.storybook/main.ts` | Storybook configuration |
| `stories/` | Component stories |

### Theme Presets

| Theme | Genre | Primary | Accent |
|-------|-------|---------|--------|
| `kingdom-quest` | Fantasy | Purple | Gold |
| `neon-terminal` | Sci-Fi | Cyan | Magenta |
| `alpha-complex` | Paranoia | Red | Yellow |
| `shadow-realm` | Horror | Crimson | Green |
| `deep-dungeon` | Dungeon | Gray | Orange |

## Getting Started

1. **Read the design system guide** to understand the architecture
2. **Check the token reference** when styling components
3. **Use Storybook** to develop and test visually
4. **Follow the pixel-perfect principles**:
   - 8px grid alignment
   - `steps()` timing functions
   - CSS variables for all colors
   - No font anti-aliasing
