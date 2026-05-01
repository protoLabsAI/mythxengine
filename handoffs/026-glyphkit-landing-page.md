# Handoff: GlyphKit Landing Page

## Summary

Static landing page for MythXEngine at `site/index.html`. Showcases the project using the GlyphKit 16-bit pixel-art design system with live theme switching between all 5 genre themes. No build step — open the file in a browser.

## PR

- **#46** — `feat/landing-page` → `main`

## Changes Made

### `site/index.html` (new file)

Single self-contained HTML file with inline CSS and JS. Dependencies loaded from CDN:

- **Google Fonts**: Press Start 2P, VT323, Share Tech Mono
- **Tailwind CSS**: CDN script tag (utility classes only)

### Page Sections

1. **Nav** — Sticky pixel-font logo + 5 theme swatch buttons + GitHub/Docs links
2. **Hero** — Glowing title, subtitle, tagline, two CTA buttons (GitHub + Docs)
3. **Stats Bar** — 4-cell grid: 116 MCP Tools / 5 Themes / 80+ Shared / 30+ World
4. **Feature Grid** — 6 pixel-bordered cards (AI GM, World Gen, Combat, GM Tools, Multi-Player, Persistence)
5. **Theme Showcase** — 5 clickable mini-preview cards with each theme's colors and fonts
6. **How It Works** — MCP architecture diagram + Claude Desktop config JSON + Quick Start commands
7. **GlyphKit Callout** — Design system promo with 5 color swatches and package name
8. **Footer** — protoLabs branding, GitHub link, copyright

### Design System Implementation

All color tokens sourced directly from `packages/mythx-theme/src/config/color-scales.ts` and the 5 preset files in `packages/mythx-theme/src/registry/presets/`. Inline CSS custom properties reproduce the full GlyphKit token set:

| Theme         | Primary             | Accent              | Border Style       | Timing          |
| ------------- | ------------------- | ------------------- | ------------------ | --------------- |
| Kingdom Quest | `#9686ab` (purple)  | `#d4a72c` (gold)    | `4px double`       | `steps(4, end)` |
| Neon Terminal | `#00d4ff` (cyan)    | `#ff00ff` (magenta) | `2px solid` + glow | `steps(4, end)` |
| Alpha Complex | `#cc0000` (red)     | `#ffcc00` (yellow)  | `2px solid`        | `steps(2, end)` |
| Shadow Realm  | `#8b2942` (crimson) | `#4a8b2a` (green)   | `4px solid`        | `steps(4, end)` |
| Deep Dungeon  | `#4a4a58` (stone)   | `#e07020` (orange)  | `4px solid`        | `steps(4, end)` |

### Key Design Rules

- **Zero border-radius** — `border-radius: 0 !important` on `*`
- **Hard shadows only** — No `blur-radius` except intentional glow effects
- **Step timing on everything** — All animations/transitions use `steps(N, end)`
- **8px grid** — All spacing in multiples of 8
- **Per-theme fonts** — Theme switch changes `--font-pixel` and `--font-body`

### JS Behavior

- **Theme switcher**: Click any `[data-theme-target]` element → sets `data-theme` on `<html>` → all CSS variables update instantly
- **Scroll reveal**: `IntersectionObserver` adds `.visible` class → `pixel-reveal` animation with staggered delay
- **No smooth animations**: All reveals use `steps()` for pixel-snap feel

## TODO for Team

### Required: Add Assets

The following files need to be created and placed in `site/`:

1. **`site/favicon.png`** — Favicon for browser tab. 32x32 or 64x64 PNG. Pixel-art style matching the brand.
2. **`site/og-image.png`** — Open Graph image for social sharing. 1200x630 recommended. Should show the MythXEngine title in pixel font with GlyphKit aesthetic (dark background, purple/gold colors from Kingdom Quest theme).

The `<link rel="icon">` and `<meta property="og:image">` tags are already in the HTML pointing to these filenames. Once the images exist, social previews and favicon will work automatically.

### Required: Set og:image URL

The `og:image` meta tag currently has a relative path (`og-image.png`). Once you know the final hosting URL, update it to an absolute URL:

```html
<meta property="og:image" content="https://your-domain.com/og-image.png" />
```

Social platforms require absolute URLs for og:image to work.

### Hosting: Cloudflare Pages

The repo already uses Cloudflare. Setup for the landing page:

1. [Cloudflare Dashboard](https://dash.cloudflare.com) → **Pages** → **Create a project**
2. Connect to GitHub → select `proto-labs-ai/mythxengine`
3. Build settings:
   - **Production branch**: `main`
   - **Build command**: _(leave empty — no build step)_
   - **Build output directory**: `site`
4. Save and deploy

Every push to `main` that touches `site/` auto-deploys.

**Custom domain** (e.g. `mythxengine.protolabs.studio`):

- Pages project → **Custom domains** → Add domain → enter the subdomain
- Cloudflare auto-creates the DNS record if the zone is already managed there

**After deploy**, update the og:image meta tag to the absolute URL:

```html
<meta property="og:image" content="https://mythxengine.protolabs.studio/og-image.png" />
```

### Optional: Content Updates

- **Tool count**: If the MCP tool count changes from 116, update the hero tagline and the stats bar
- **Theme tokens**: If `color-scales.ts` or theme presets change, sync the CSS variables in the `<style>` block. Each theme is a `[data-theme="name"]` selector with `--color-*` variables.
- **Links**: GitHub URL is `https://github.com/ai-citizens/mythxengine`. Update if the repo moves.

## How to Test

```bash
# Open locally
open site/index.html

# Or serve it
npx serve site/
```

1. Page loads in Kingdom Quest (fantasy) theme by default
2. Click each of the 5 colored squares in the nav bar — entire page recolors
3. Click theme preview cards in the "5 Genre Themes" section — also switches themes
4. Scroll down — elements snap into view (no smooth fade, pixel-style reveal)
5. CRT scanline lines visible across the page (subtle horizontal stripes)
6. Resize to mobile width — layout stacks, text scales down, grid maintained
7. Check both CTA buttons link to correct GitHub URL
8. Verify no smooth animations anywhere — everything uses step timing

## Architecture Notes

- **No build step**: Intentional. This is a marketing/showcase page, not part of the app. Keeping it as a single HTML file with CDN deps means zero maintenance burden.
- **Inline CSS tokens**: The CSS variables duplicate what's in `@mythxengine/mythx-theme`. This is intentional — the landing page should not depend on the package build pipeline. If theme tokens change upstream, the landing page CSS should be manually synced.
- **Tailwind CDN**: Used for utility classes only (flexbox, grid, spacing). All custom styling is in the inline `<style>` block. Could be removed if desired — it just saves some boilerplate.
