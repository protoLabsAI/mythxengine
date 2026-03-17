# AI SDK Migration

Replace CopilotKit with Vercel AI SDK v6 for full control over chat UI, tool rendering, and agent execution. Eliminate LangGraph server dependency. Establish TDD baseline.

**Status:** active
**Created:** 2026-03-17T06:25:40.538Z
**Updated:** 2026-03-17T07:17:27.807Z

## PRD

### Situation

MythxEngine uses CopilotKit v1.51 + LangGraph for its AI game master chat interface. CopilotKit wraps the chat UI with opinionated chrome that conflicts with the GlyphKit 16-bit aesthetic. The agent runs as an external LangGraph Docker service on port 8123, adding deployment complexity for Electron. CopilotKit's action system provides display and interactive actions but with untyped args requiring manual casting. The Ava project has already proven the AI SDK v6 pattern in production.

### Problem

1. CopilotKit UI requires 100+ lines of CSS overrides and still leaks default styling. 2) External LangGraph server adds Docker dependency and port conflicts. 3) useCopilotAction args are untyped — every display action casts manually. 4) No direct control over streaming, message persistence, or tool rendering. 5) Agent state emission tightly coupled to CopilotKit transport.

### Approach

Big bang migration: rip out all 8 @copilotkit/\* packages. Server: new /api/chat route using streamText() with tools from @rpg-mcp/tools via toAISDKTools() adapter. Agent loop runs inline via maxSteps. Client: useChat() replaces CopilotChat, message.parts replaces useCopilotAction. Interactive actions use client-side tools + addToolOutput(). State emission moves to WebSocket EventBus. Provider pattern from Ava for credential chain. TDD baseline before, verification after.

### Results

1. Full visual control — GlyphKit aesthetic native. 2) No external LangGraph server — Electron-friendly. 3) Typed tool results via Zod. 4) Direct streaming control. 5) Explicit message persistence via Payload CMS. 6) Extensible provider pattern.

### Constraints

Must preserve all 116 tools. All 11 display action cards must render identically. All 6 interactive actions must block agent. WebSocket EventBus must continue working. World gen stays separate. Electron must work. Build+tests must pass. Use activeTools to limit per-request tool count. Never await addToolOutput in handlers.

## Milestones

### 1. M1: TDD Baseline + Provider Foundation

Establish test coverage baseline for CopilotKit integration points. Create AI SDK provider and tool adapter infrastructure.

**Status:** completed

#### Phases

1. **Baseline integration tests for current flow** (medium)
2. **AI SDK provider + toAISDKTools adapter** (medium)

### 2. M2: Server-Side Migration

Replace /api/copilotkit with /api/chat using streamText(). Eliminate LangGraph dependency. Move agent loop inline.

**Status:** pending

#### Phases

1. **New /api/chat route with streamText()** (large)
2. **Agent state emission via WebSocket EventBus** (medium)

### 3. M3: Client-Side Migration

Replace CopilotKit provider, hooks, and CopilotChat with AI SDK useChat() and message.parts rendering.

**Status:** pending

#### Phases

1. **useGameChat hook + AgentProvider** (large)
2. **message.parts rendering for display + interactive actions** (large)

### 4. M4: Chat UI + Cleanup

Update SoloView, remove all CopilotKit packages and CSS, verify end-to-end.

**Status:** pending

#### Phases

1. **SoloView chat integration + Storybook update** (medium)
2. **Remove CopilotKit packages + CSS + final verification** (medium)
