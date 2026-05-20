# GlyphKit Button (/Card/Dialog) Architecture Decision

**Status:** **Decided 2026-05-19 — Option A.** Single composed `<Button>`/`<Card>`/`<Dialog>` in `@mythxengine/glyphkit`. `Pixel*` prefix dropped on these three. `PixelMotion` and `*VariantPresets` remain as the low-level escape hatch.
**Context:** `projects/glyphkit-audit/inventory.md` §4.1 — "two half-buttons" problem.

## The problem

Two ways to make a button today:

1. **`PixelButton` (from `@mythxengine/glyphkit/motion`)** — pure animation wrapper around `motion.button`. Ships no color, border, padding, or font. Consumers bring all styling via `className`.

   ```tsx
   <PixelButton
     variant="pixel"
     className="bg-[var(--primary)] text-[var(--primary-foreground)] px-4 py-2"
   >
     Press Start
   </PixelButton>
   ```

2. **`apps/web/src/components/ui/button.tsx`** — shadcn-style styled Button with 8 visual variants (`default`, `destructive`, `outline`, `secondary`, `ghost`, `link`, `pixel`, `neon`, `clearance`) and 5 sizes. No animation.

   ```tsx
   <Button variant="pixel" size="lg" pixelFont>
     START GAME
   </Button>
   ```

A consumer who wants "themed button + retro press" composes them by hand or rolls their own. The package surface is confused — neither component is a complete answer. Same shape for `PixelCard` vs `card.tsx` and `PixelDialog` vs (the absence of a styled dialog).

## Three viable options

### Option A — Single composed `<Button>` in `@mythxengine/glyphkit`

Fold styling and animation into one primitive. The current `PixelButton` either becomes a low-level escape hatch or goes away entirely.

```tsx
// New: @mythxengine/glyphkit
import { Button } from "@mythxengine/glyphkit";

<Button variant="pixel" size="lg">START</Button>
<Button variant="neon" motion="glow">JACK IN</Button>
<Button variant="ghost" motion="none">Cancel</Button>
```

Internally bundles the cva styling layer + the motion variant. `motion` prop defaults to a sensible pairing per `variant` (e.g. `variant="pixel"` → `motion="pixel"`).

| Pros                                                                      | Cons                                                                               |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| One obvious primitive. External consumers don't think about composition.  | Tighter coupling between styling and animation.                                    |
| Matches shadcn's mental model. Onboarding-friendly.                       | Breaking change for existing apps consuming `PixelButton` directly.                |
| Same pattern composes for Card/Dialog → consistent API across primitives. | Slightly larger bundle when animation isn't wanted (mitigated by `motion="none"`). |

### Option B — Keep both, document the composition

Formalize the current pattern. Ship the styled `Button` _and_ keep `PixelButton`. Use shadcn's `asChild` pattern or a `motion` prop so they layer cleanly.

```tsx
// asChild pattern (Radix-style)
<PixelButton variant="pixel" asChild>
  <Button variant="pixel" size="lg">START</Button>
</PixelButton>

// Or: motion prop on Button that delegates to PixelButton internally
<Button variant="pixel" motion="pixel" size="lg">START</Button>
```

| Pros                                                                  | Cons                                                                  |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Separation of concerns: styling and animation are independent layers. | Two primitives doing related work — consumers must learn both.        |
| Power users can mix styles with arbitrary animations.                 | Default ergonomics worse than Option A.                               |
| Minimal breakage: existing `PixelButton` users unaffected.            | The "two halves" problem persists as a documented feature, not a bug. |

### Option C — Tokens + motion only (drop the primitive ambition)

Declare GlyphKit is not a component library. Drop `PixelButton`, `PixelCard`, `PixelDialog` from the package surface. Keep `PixelMotion`, the `*Variants` exports, `Icon`, `PixelToast`, themes, generators, icons. Document that consumers compose with their own primitives.

```tsx
// Consumer (e.g. apps/web)
import { PixelMotion, buttonVariantPresets } from "@mythxengine/glyphkit/motion";

function Button({ children, ...props }) {
  return (
    <PixelMotion
      as="button"
      variants={buttonVariantPresets.pixel}
      className="bg-[var(--primary)] text-[var(--primary-foreground)] px-4 py-2 border-pixel border-[var(--accent)]"
      {...props}
    >
      {children}
    </PixelMotion>
  );
}
```

| Pros                                                                         | Cons                                                                                     |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Smallest, clearest API. "Tokens + motion + icons" is a tight elevator pitch. | External consumers face the same friction apps/web did — they roll their own primitives. |
| No competition with shadcn / Radix / Headless UI for the primitives layer.   | "Component library" expectations from npm browsers may not be met.                       |
| Lowest maintenance — fewer surfaces to keep in sync across themes.           | apps/web's existing primitives stay app-local indefinitely (no migration path back).     |

## Recommendation

**Option A** is the strongest fit if GlyphKit aims to be a genuine drop-in design system. The current `PixelButton` is essentially an animation-only primitive that few consumers (internal or external) want as-is — wrapping it with styles every time is friction. Folding both layers behind a single component matches reader expectations.

The breaking change for apps/web is contained: `PixelButton` import sites would migrate to `Button`, but apps/web already uses its own `Button` for styled cases — so the migration is "drop the PixelButton-wrapping-Button pattern" and "import Button from @mythxengine/glyphkit". Small in practice.

Option C is the **honest** answer if you don't want to be in the component-maintenance business long-term. The lib becomes "design tokens + motion primitives + icons", which is a legitimate and well-scoped product.

Option B is the worst of both worlds — keeps the friction without committing to a direction.

## Decision required

What you pick gates:

- whether to migrate `apps/web/ui/{button,card,badge,input,…}` into `@mythxengine/glyphkit` (Option A: yes, all of them; Option B: only the non-shadcn ones; Option C: none)
- whether to add `Tooltip`, `Popover`, `DropdownMenu` to the lib (Option A/B: yes; Option C: no)
- whether `PixelButton/Card/Dialog` get renamed (Option A: yes, drop `Pixel*` prefix; Option B: no; Option C: removed entirely)
