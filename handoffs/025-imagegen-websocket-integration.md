# Handoff: ImageGen WebSocket Integration

## Summary

Completed end-to-end integration of the SDXL image generation service with the web app, including fixing critical WebSocket race conditions with React Strict Mode.

## Changes Made

### WebSocket Hook Fixes (`apps/web/src/hooks/useImageGen.ts`)

Fixed React Strict Mode race condition that caused WebSocket connections to fail:

1. **Stale connection handling** - Check if WebSocket is still current before processing open/close events
2. **Proper cleanup** - Clear ref before closing, only close if connection is OPEN
3. **Reset reconnect counter** - Don't sabotage reconnection by maxing out counter during cleanup
4. **Close existing before new** - In `connect()`, close any existing WebSocket first

### LocalStorage Persistence

Added `@uidotdev/usehooks` for cross-tab synchronized localStorage:

- Pending requests persist through page refreshes
- Auto-expires after 5 minutes
- 30-second timeout on reconnect if no updates received
- Syncs across browser tabs

### Server Event Routing (`apps/web/server.ts`)

Fixed imagegen events not reaching browser clients:

- **Issue**: Server filtered events by `sessionId`, but imagegen service only sends `requestId`
- **Fix**: Removed sessionId filter - client already filters by requestId

### Docker Configuration

- **Disabled torch.compile** - Was causing subprocess crashes during JIT compilation
- **Added gcc/g++** to imagegen Dockerfile for triton compilation support

### Storybook Cleanup

- Moved stories from `apps/web/.storybook/` to root `stories/` directory
- Removed duplicate Storybook Docker configuration
- Stories now work with root-level Storybook setup (`pnpm storybook`)

### Documentation

Added to `CLAUDE.md`:

- **WebSocket + React Strict Mode pattern** - How to properly handle WebSocket refs with double-mount
- **useLocalStorage pattern** - Using refs for setters in callbacks

## Files Changed

- `apps/web/src/hooks/useImageGen.ts` - WebSocket hook with race condition fixes
- `apps/web/server.ts` - Removed sessionId filter for imagegen events
- `apps/web/src/components/imagegen/ImageGenTestConnected.tsx` - Connection state UI
- `apps/web/src/components/imagegen/ImageGenErrorBoundary.tsx` - Error boundary (new)
- `apps/web/src/app/(frontend)/test/imagegen/page.tsx` - Test page
- `docker-compose.yml` - Disabled torch.compile
- `services/imagegen/Dockerfile` - Added gcc/g++
- `stories/9-Features/ImageGen/ImageGenTest.stories.tsx` - Moved story
- `CLAUDE.md` - Added React patterns documentation
- `.gitignore` - Added `apps/web/media/`

## Testing

1. Start services: `docker compose up -d`
2. Start web app: `pnpm dev` (from root or apps/web)
3. Navigate to `http://localhost:3000/test/imagegen`
4. Enter prompt and click Generate
5. Should see progress updates and final image

## Known Issues

- `@mythxengine/types` vitest config has Storybook dependency issue (pre-existing)
- Some framer-motion type mismatches (pre-existing)

## Future Improvements

1. Re-enable torch.compile after debugging subprocess crash
2. Add session-based request tracking in imagegen service
3. Add queue position indicator in UI
