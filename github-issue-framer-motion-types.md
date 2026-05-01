# GitHub Issue: apps/web: framer-motion type conflicts causing typecheck failures

**Labels:** bug, infrastructure, priority/medium, area/frontend

## Summary

The apps/web package has type conflicts between framer-motion and @mythxengine/mythx-theme motion components, causing typecheck failures. This blocks normal `git push` operations and requires `--no-verify` to bypass pre-push hooks.

## Reproduction Steps

1. Run typecheck on apps/web:

   ```bash
   cd apps/web
   pnpm typecheck
   ```

2. Or run full CI typecheck:
   ```bash
   pnpm turbo typecheck
   ```

## Observed Errors

The errors occur in multiple component files using motion components:

- `src/components/game-events/ClockTickCard.tsx`
- `src/components/game-events/TestOutcomeCard.tsx`
- `src/components/menu/MenuCursor.tsx`
- `src/components/play-hub/JoinCodeInput.tsx`
- `src/components/world-library/WorldFilters.tsx`

Example error:

```
Property 'type' does not exist on type 'IntrinsicAttributes & PixelMotionProps'.
```

The root cause appears to be version mismatches between:

- `framer-motion@11.18.2` (in apps/web)
- `motion-dom@12.30.1` (in mythx-theme)

## Related Changes

- This blocks the unified inventory system PR which added:
  - `packages/types/vitest.config.ts`
  - `packages/mcp-server/vitest.config.ts`

These vitest configs were added to fix Storybook test configuration issues but are unrelated to the framer-motion type conflicts.

## Suggested Triage Steps

1. Run full CI to catalog all affected files
2. Identify offending type definitions between framer-motion and mythx-theme motion exports
3. Try upgrading/downgrading framer-motion or @types/framer-motion
4. Consider pinning versions across packages for consistency
5. Add CI gate to prevent commits using `--no-verify` without explicit approval

## Impact

- Developers must use `--no-verify` flag for git push
- Pre-push hooks don't catch actual new type errors
- CI may fail silently on type issues
