# Documentation

Index for `docs/`. Grouped by freshness: **Current** (active direction,
kept up to date), **Reference** (factual/still-useful, but check dates —
audits are point-in-time snapshots), and **Archived** (superseded, moved
to [`_archive/`](./_archive/) with a tombstone note).

The play surface pivoted to the **frame loop** on 2026-06-10 — see
[`frame-loop-design.md`](./frame-loop-design.md). Docs describing the
chat-first SoloView as the canonical surface predate that pivot; the
chat path still exists as legacy-pending-parity.

## Current

| Document                                                                   | Description                                                                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [frame-loop-design.md](./frame-loop-design.md)                             | The frame-loop pivot: scene types, Terminal layout decision, `GameFrame` contract, reuse map (2026-06-10)         |
| [frame-loop-audit.md](./frame-loop-audit.md)                               | Frame vs chat data-flow audit: what the frame executor still skips, prioritized gap table, `runGMTurn` merge plan |
| [accepted-world-images.md](./accepted-world-images.md)                     | Shared accepted-image selection, preview exclusion, and role fallbacks                                            |
| [media-storage-concurrency.md](./media-storage-concurrency.md)             | Media transactions, immutable asset URLs, and historical retention                                                |
| [world-pack-crud-api.md](./world-pack-crud-api.md)                         | HTTP surface backing the world-browser: entity routes, image gen+upload, optimistic concurrency, ref integrity    |
| [finetuning-data-pipeline.md](./finetuning-data-pipeline.md)               | Training-data capture (Phases 2–3 shipped, Phase 4 in flight, Phase 5 pickup brief)                               |
| [llm-connections-architecture.md](./llm-connections-architecture.md)       | Connections layer internals. Note: issue #554 drops the Claude-subscription kind — OpenAI-compatible only         |
| [llm-connections.md](./llm-connections.md)                                 | User-facing guide for the Connections + Assignment settings tabs                                                  |
| [context-compaction-architecture.md](./context-compaction-architecture.md) | Story pages as canonical history summaries (shipped 2026-05-07); the frame loop reuses them for long-range memory |
| [bundled-pack-workflow.md](./bundled-pack-workflow.md)                     | Authoring + shipping bundled world packs                                                                          |
| [runbooks/staging-rebuild.md](./runbooks/staging-rebuild.md)               | Rebuild/redeploy the local staging stack after PRs land                                                           |
| [dev/](./dev/README.md)                                                    | Developer guides: design system, Storybook, theme tokens, glyphkit, LangGraph chat architecture                   |
| [prompt-engineering/](./prompt-engineering/README.md)                      | Langfuse setup/workflow, prompt-writing guide                                                                     |

## Reference

### Parked workstream specs (monetization — see STATUS.md "Parked workstreams")

| Document                                                       | Description                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------- |
| [desktop-release-setup.md](./desktop-release-setup.md)         | Sign + notarize + auto-update runbook (specced, not executed)        |
| [license-system-spec.md](./license-system-spec.md)             | License issuance/validation/gating (backend + activation UX shipped) |
| [telemetry-system-spec.md](./telemetry-system-spec.md)         | Anonymous product analytics (spec only)                              |
| [audits/api-license-gating.md](./audits/api-license-gating.md) | Endpoint-by-endpoint gate inventory (2026-05-04)                     |

### Architecture & guides

| Document                                                                         | Description                                                                                                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [architecture-patterns.md](./architecture-patterns.md)                           | Design patterns used in the MCP server packages                                                                                                         |
| [building-mcp-servers.md](./building-mcp-servers.md)                             | General guide to MCP server development                                                                                                                 |
| [quick-start.md](./quick-start.md)                                               | Minimal MCP server in 10 minutes                                                                                                                        |
| [play-loop.md](./play-loop.md)                                                   | Chat-path play loop (UI → `/api/chat` → tools → cards). Mechanics still accurate; its "chat-first is canonical" framing is superseded by the frame loop |
| [agent-dynamic-components-inventory.md](./agent-dynamic-components-inventory.md) | Inventory of dynamic components the agent renders into chat SoloView (legacy surface)                                                                   |
| [offline-first-architecture.md](./offline-first-architecture.md)                 | Serwist service-worker precaching setup                                                                                                                 |
| [service-worker-caching.md](./service-worker-caching.md)                         | Two-layer client cache for world-pack GETs                                                                                                              |
| [deployment.md](./deployment.md)                                                 | Service-worker deployment notes                                                                                                                         |
| [pwa/installability.md](./pwa/installability.md)                                 | Manifest + install prompt details                                                                                                                       |
| [llm-connections-redesign.md](./llm-connections-redesign.md)                     | Design rationale + rollout history for the Connections work (shipped 2026-05)                                                                           |
| [gm/gm-mastery-101.md](./gm/gm-mastery-101.md)                                   | Alexandrian GM-technique synthesis backing the GM-support tools                                                                                         |

### Audits & roadmaps (point-in-time snapshots)

| Document                                                               | Description                                                                                                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [mcp-tool-inventory.md](./mcp-tool-inventory.md)                       | Tool-surface ground truth + drift list (2026-05-03)                                                                                          |
| [rulebook-audit.md](./rulebook-audit.md)                               | Every implemented game-mechanic rule, chaptered to seed a rulebook schema                                                                    |
| [world-gen-tracing-audit.md](./world-gen-tracing-audit.md)             | World-gen flow + Langfuse coverage; punch list still unimplemented                                                                           |
| [design-audit.md](./design-audit.md)                                   | IA rework proposal for the dev/world-browser surface                                                                                         |
| [audits/chat-flow-audit.md](./audits/chat-flow-audit.md)               | Chat→tool→state→UI pipeline audit (2026-05-06, chat surface)                                                                                 |
| [audits/storybook-vs-app-audit.md](./audits/storybook-vs-app-audit.md) | Stories ↔ app component cross-reference (2026-05-07)                                                                                         |
| [audits/ui-consistency-audit.md](./audits/ui-consistency-audit.md)     | Size/theme picker audit (2026-05-07)                                                                                                         |
| [meta-progression-roadmap.md](./meta-progression-roadmap.md)           | Concept-stage cross-run persistence roadmap                                                                                                  |
| [research/](./research/)                                               | Background research (agent systems, multiplayer design, SDXL pixel art, …) — multiplayer work is deferred indefinitely                       |
| [spikes/](./spikes/)                                                   | Spike notes (extensible rules, pixelgen/Tauri, sd-cpp sidecar)                                                                               |
| [superpowers/](./superpowers/)                                         | March-2026 planning artifacts (plans + specs). Multiplayer items deferred; chat-first design superseded by the frame loop. Historical record |

## Archived (`_archive/`)

Each file carries a tombstone note (what superseded it, when).

| Document                                                                              | Superseded by                                                     |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| [\_archive/play-flow-diagram.md](./_archive/play-flow-diagram.md)                     | `play-loop.md` + `frame-loop-design.md`                           |
| [\_archive/event-flow-audit.md](./_archive/event-flow-audit.md)                       | AI SDK migration; `dev/langgraph/chat-architecture.md`            |
| [\_archive/ai-sdk-vs-copilotkit.md](./_archive/ai-sdk-vs-copilotkit.md)               | Migration completed; `dev/langgraph/chat-architecture.md`         |
| [\_archive/onboarding-llm-config-audit.md](./_archive/onboarding-llm-config-audit.md) | `llm-connections-architecture.md` / `llm-connections-redesign.md` |
| [\_archive/agent-storage-fix.md](./_archive/agent-storage-fix.md)                     | Resolved; shared SQLite tool context                              |
| [\_archive/dynamic-components-audit.md](./_archive/dynamic-components-audit.md)       | AgentToolCatalog work (#316–#321)                                 |

## Quick Links

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [MCP SDK](https://github.com/modelcontextprotocol/sdk)
- [MCP Inspector](https://github.com/modelcontextprotocol/inspector)
