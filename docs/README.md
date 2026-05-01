# Documentation

Guides for MythxEngine — the AI-powered tabletop RPG engine.

## Contents

| Document                                                                   | Description                                                                                                      |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [Quick Start](./quick-start.md)                                            | Get a minimal server running in 10 minutes                                                                       |
| [Building MCP Servers](./building-mcp-servers.md)                          | Comprehensive guide to MCP server development                                                                    |
| [Architecture Patterns](./architecture-patterns.md)                        | Design patterns used in this project                                                                             |
| [Meta-Progression Roadmap](./meta-progression-roadmap.md)                  | Concept-stage roadmap for cross-run persistence: pack/save/session three-layer model, four-pillar retention loop |
| [PWA Installability](./pwa/installability.md)                              | Service worker, manifest, and install prompt details                                                             |
| [Agent Systems Best Practices](./research/agent-systems-best-practices.md) | LangGraph/AI agent design research                                                                               |

## Overview

This project is a production-ready AI-powered TTRPG engine:

- **Monorepo structure** with separate packages for types, engine, tools, and agents
- **Pure game engine** with deterministic seeded RNG mechanics
- **File-based persistence** for session state
- **116 game tools** for RPG gameplay (MCP and LangGraph transport-agnostic)
- **PWA-enabled web app** — installable from Chrome/Edge/Opera, self-hosted pixel fonts

## Quick Links

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [MCP SDK](https://github.com/modelcontextprotocol/sdk)
- [MCP Inspector](https://github.com/modelcontextprotocol/inspector)
