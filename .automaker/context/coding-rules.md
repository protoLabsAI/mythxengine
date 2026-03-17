# Coding Rules

## TypeScript

- **Never use `any`** — use proper types from the appropriate packages (`WorldContentPack` from `@rpg-mcp/worlds`, `SessionState` from `@rpg-mcp/types`). If types are missing, add them to the source package.
- Full TypeScript strict mode. Zod validation at system boundaries.
- Use `tsgo --noEmit` for fast type checking.

## Architecture Boundaries

The dependency hierarchy is strict: `types → engine → tools → mcp-server/web`

- **Engine** (`packages/engine/`): Pure game mechanics only. No I/O, no external deps except types. Returns outcomes, never interprets position into GM moves.
- **Tools** (`packages/tools/`): Business logic layer. Calls engine for mechanics, then derives GM moves via `getGMMoves()` from `@rpg-mcp/types`.
- **Engine NEVER calls runtime functions** from `@rpg-mcp/types` (like `getGMMoves()`). Engine depends only on type definitions.

## Adding Shared Tools (preferred pattern)

1. Create in `packages/tools/src/<domain>/`
2. Define input schema with Zod (single source of truth)
3. Use `defineSharedTool()` helper
4. Export from domain `index.ts`, re-export from `packages/tools/src/index.ts`
5. MCP adapter converts automatically via `toMCPTools()`

## React / Frontend

- **WebSocket hooks**: Always check `wsRef.current === ws` before processing events. Clear ref before closing. Reset reconnect counters on mount. Close existing before creating new connections.
- **Persist state**: Use `@uidotdev/usehooks` `useLocalStorage` for state that survives refreshes.
- CopilotKit display/interactive actions are the primary UI pattern — no stages or interrupts.

## Desktop (Electron)

- `prepare-server.mjs LOCAL_PACKAGES`: Add workspace deps to BOTH `package.json` AND this array.
- Payload patch for `payload@3.77.0` ESM import fix (Node 22 + tsx compat).

## Git

- Branch from `main` (single-branch workflow for this project)
- PRs target `main`
