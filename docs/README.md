# Documentation

Guides for MythxEngine — the AI-powered tabletop RPG engine.

## Contents

| Document                                                                      | Description                                                                                                                                                      |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Quick Start](./quick-start.md)                                               | Get a minimal server running in 10 minutes                                                                                                                       |
| [Building MCP Servers](./building-mcp-servers.md)                             | Comprehensive guide to MCP server development                                                                                                                    |
| [Architecture Patterns](./architecture-patterns.md)                           | Design patterns used in this project                                                                                                                             |
| [Meta-Progression Roadmap](./meta-progression-roadmap.md)                     | Concept-stage roadmap for cross-run persistence: pack/save/session three-layer model, four-pillar retention loop                                                 |
| [MCP Tool Inventory](./mcp-tool-inventory.md)                                 | Pre-publish audit: live tool count, orphans, dupes, undocumented tools, action list                                                                              |
| [Agent Dynamic Components Inventory](./agent-dynamic-components-inventory.md) | Canonical inventory of every tool the agent renders to SoloView via the chat stream — display, server-display, interactive                                       |
| [Onboarding + LLM Config Audit](./onboarding-llm-config-audit.md)             | LLM config flow end-to-end + proposed setup wizard + settings tab. Replaces edit-a-.env-and-restart with first-run UI flow                                       |
| [World-Gen Flow + Langfuse Tracing Audit](./world-gen-tracing-audit.md)       | Full UI-to-delivery world-build spec, UI vs script comparison, Langfuse coverage gaps, ordered punch list                                                        |
| [World-Pack CRUD API](./world-pack-crud-api.md)                               | Reference for the HTTP surface backing the world-browser: entity routes, schema/manifest, image gen+upload, optimistic concurrency, ref integrity, audit history |
| [Design Audit + IA Rework](./design-audit.md)                                 | Phase-based information architecture proposal: WorkspaceLayout chrome, Storybook reorg, theme tokens. Punch list ordered P0 → P3                                 |
| [PWA Installability](./pwa/installability.md)                                 | Service worker, manifest, and install prompt details                                                                                                             |
| [Agent Systems Best Practices](./research/agent-systems-best-practices.md)    | LangGraph/AI agent design research                                                                                                                               |

## Overview

This project is a production-ready AI-powered TTRPG engine:

- **Monorepo structure** with separate packages for types, engine, tools, and agents
- **Pure game engine** with deterministic seeded RNG mechanics
- **File-based persistence** for session state
- **~275 transport-agnostic shared tools** for RPG gameplay — consumed by the AI SDK chat path (`/api/chat`), the MCP server (external clients), and the world-generation LangGraph workflow
- **PWA-enabled web app** — installable from Chrome/Edge/Opera, self-hosted pixel fonts

## Quick Links

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [MCP SDK](https://github.com/modelcontextprotocol/sdk)
- [MCP Inspector](https://github.com/modelcontextprotocol/inspector)
