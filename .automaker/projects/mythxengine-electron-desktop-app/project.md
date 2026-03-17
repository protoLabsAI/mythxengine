# MythxEngine Electron Desktop App

Ship MythxEngine as a downloadable desktop app (macOS/Windows/Linux) by wrapping the existing Next.js app in an Electron shell, migrating Payload CMS from MongoDB to SQLite for zero-dependency persistence, and bundling the server so users just download and play.

**Status:** active
**Created:** 2026-02-24T16:09:00.083Z
**Updated:** 2026-03-16T17:21:47.879Z

## PRD

### Situation

MythxEngine is a full-stack AI RPG engine running as a Next.js 15 web app with a custom HTTP/WebSocket server, Payload CMS backed by MongoDB, and a separate LangGraph AI agent. The codebase already has clean architectural separation: game tools are transport-agnostic, Payload is an interchangeable adapter, and the server.ts entry point supports graceful startup. A reference Electron implementation exists at the AVA repo (apps/ui) using vite-plugin-electron + electron-builder with a main process that spawns the backend as a child process and a renderer that loads from localhost.

### Problem

Users must run MongoDB, Node.js, a LangGraph agent, and manually set environment variables just to play the game. There is no distributable desktop app — the only way to run MythxEngine is by cloning the repo and running pnpm dev. This is a significant barrier to adoption.

### Approach

Follow AVA's proven Electron pattern: (1) Migrate Payload from MongoDB to SQLite using the officially supported @payloadcms/db-sqlite adapter — zero config, single file DB, no external services. (2) Create apps/desktop as a new Electron workspace package using vite-plugin-electron + electron-builder. The main process spawns the built Next.js server as a child process, allocates ports dynamically, and handles app lifecycle. The preload script exposes only native Electron features (dialogs, shell, getServerUrl, getApiKey). The renderer loads the Next.js app from localhost. (3) Create a prepare-server.mjs script that bundles the Next.js build + required node_modules into extraResources for packaging. The LangGraph agent URL is user-configurable (external service or self-hosted).

### Results

A downloadable .dmg (macOS), .exe installer (Windows), and .AppImage (Linux) that launches MythxEngine with zero external dependencies. Users configure their Anthropic API key and LangGraph agent URL on first run. Sessions and world packs persist in a local SQLite file. The web app experience is identical — same React UI, same WebSocket event bus, same CopilotKit chat interface.

### Constraints

LangGraph agent stays external — user provides LANGGRAPH_DEPLOYMENT_URL (no Python bundling),Must not break the existing web app or pnpm dev workflow,SQLite migration must be schema-compatible with existing Payload collections (6 total: Sessions, Characters, Worlds, Messages, Media, Users),Follow AVA's vite-plugin-electron pattern exactly — minimal IPC, HTTP for business logic,Electron version: 39.x to match AVA's proven version,Apps/desktop is a new pnpm workspace package — does not modify apps/web,No auto-updater in v1 (add in later milestone)

## Milestones

### 1. SQLite Migration

Swap Payload CMS from MongoDB to SQLite using @payloadcms/db-sqlite. Remove the MongoDB requirement so the app can run with zero external database services. Validate all 6 collections work correctly with the new adapter.

**Status:** pending

#### Phases

1. **Install SQLite adapter and update Payload config** (small)
2. **Validate all collections and API routes with SQLite** (medium)

### 2. Electron Shell

Create apps/desktop as a new pnpm workspace Electron package using vite-plugin-electron. Implement main process, preload script, and renderer. Main process spawns the Next.js server as a child process on a dynamic port.

**Status:** pending

#### Phases

1. **Scaffold apps/desktop package with Electron + Vite** (small)
2. **Implement main process — spawn Next.js server and manage app lifecycle** (large)
3. **Implement preload script and first-run setup flow** (medium)

### 3. Server Bundling

Create a prepare-server.mjs script that bundles the built apps/web output with its required node_modules into a self-contained directory for Electron's extraResources. This is the critical step that makes the app distributable.

**Status:** pending

#### Phases

1. **Write prepare-server.mjs bundle script** (large)
2. **Configure electron-builder and test packaged build** (medium)

### 4. Polish & Distribution

App icon, loading screen, environment variable handling, CI build for all three platforms, and documentation for the download/setup flow.

**Status:** pending

#### Phases

1. **App icon, loading screen, and window chrome** (medium)
2. **GitHub Actions CI for cross-platform builds and documentation** (small)
