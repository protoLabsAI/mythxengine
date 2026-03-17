# PRD: AI SDK Migration

## Situation

MythxEngine uses CopilotKit v1.51 + LangGraph for its AI game master chat interface. CopilotKit wraps the chat UI with opinionated chrome that conflicts with the GlyphKit 16-bit aesthetic. The agent runs as an external LangGraph Docker service on port 8123, adding deployment complexity for Electron. CopilotKit's action system provides display and interactive actions but with untyped args requiring manual casting. The Ava project has already proven the AI SDK v6 pattern in production.

## Problem

1. CopilotKit UI requires 100+ lines of CSS overrides and still leaks default styling. 2) External LangGraph server adds Docker dependency and port conflicts. 3) useCopilotAction args are untyped — every display action casts manually. 4) No direct control over streaming, message persistence, or tool rendering. 5) Agent state emission tightly coupled to CopilotKit transport.

## Approach

Big bang migration: rip out all 8 @copilotkit/\* packages. Server: new /api/chat route using streamText() with tools from @rpg-mcp/tools via toAISDKTools() adapter. Agent loop runs inline via maxSteps. Client: useChat() replaces CopilotChat, message.parts replaces useCopilotAction. Interactive actions use client-side tools + addToolOutput(). State emission moves to WebSocket EventBus. Provider pattern from Ava for credential chain. TDD baseline before, verification after.

## Results

1. Full visual control — GlyphKit aesthetic native. 2) No external LangGraph server — Electron-friendly. 3) Typed tool results via Zod. 4) Direct streaming control. 5) Explicit message persistence via Payload CMS. 6) Extensible provider pattern.

## Constraints

Must preserve all 116 tools. All 11 display action cards must render identically. All 6 interactive actions must block agent. WebSocket EventBus must continue working. World gen stays separate. Electron must work. Build+tests must pass. Use activeTools to limit per-request tool count. Never await addToolOutput in handlers.
