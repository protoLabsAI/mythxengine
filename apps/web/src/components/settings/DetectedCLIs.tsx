"use client";

/**
 * DetectedCLIs — surfaces local CLI subscriptions (Claude Code today,
 * Codex / Gemini / OpenCode in later phases) so a user can one-click
 * onto their existing paid subscription instead of pasting an API key.
 *
 * Polls the per-CLI status endpoints on mount. For each detected CLI:
 *   - `not_installed`        → muted "Not installed" + link to install docs
 *   - `installed_not_auth`   → "Run `<cli> login`" + copy-to-clipboard
 *   - `installed_authed`     → "Use this connection" CTA that creates a
 *     matching Connection (e.g. anthropic-oauth with oauthSource:
 *     claude-cli) via the parent's onCreate callback.
 *
 * Falls through visually — when no CLI is detected, the section is a
 * tight muted line saying "no CLI subscriptions detected" rather than
 * eating the whole tab. Power-user API-key flow stays below.
 */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Connection } from "@mythxengine/agents/config";

export type ClaudeAuthMethod = "credentials_file" | "keychain" | "env" | "none";

export interface ClaudeCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: ClaudeAuthMethod;
}

export type CodexAuthMethod = "chatgpt" | "api_key" | "none";

export interface CodexCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: CodexAuthMethod;
}

export type GeminiAuthMethod = "oauth" | "api_key" | "none";

export interface GeminiCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: GeminiAuthMethod;
}

export interface OpenCodeCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  providers: string[];
}

type ProbeState<T> =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; status: T };

export interface DetectedCLIsProps {
  /**
   * Existing user-saved connections — used to suppress the "Use this
   * connection" CTA when an `anthropic-oauth` connection already wraps
   * the same source (avoids creating duplicates on every settings open).
   */
  connections: Connection[];
  /**
   * Called when the user accepts the one-click connect CTA. Caller
   * appends the produced connection to the user's saved list.
   */
  onCreate?: (connection: Connection) => void;
  className?: string;
}

const CLAUDE_LOGIN_CMD = "claude login";
const CLAUDE_INSTALL_URL = "https://docs.claude.com/en/docs/claude-code/quickstart";
const CODEX_LOGIN_CMD = "codex login";
const CODEX_INSTALL_URL = "https://github.com/openai/codex";
const GEMINI_LOGIN_CMD = "gemini";
const GEMINI_INSTALL_URL = "https://github.com/google-gemini/gemini-cli";
const OPENCODE_LOGIN_CMD = "opencode auth login";
const OPENCODE_INSTALL_URL = "https://opencode.ai/docs";

/**
 * Generic probe hook — fetches `path`, sets a discriminated-union
 * state machine, cancels in-flight requests on unmount. One per
 * detected CLI; sharing the same shape keeps the per-row code
 * symmetric.
 */
function useStatusProbe<T>(path: string): ProbeState<T> {
  const [state, setState] = React.useState<ProbeState<T>>({ kind: "loading" });
  React.useEffect(() => {
    let cancelled = false;
    fetch(path)
      .then(async (res) => {
        if (!res.ok) throw new Error(`status ${res.status}`);
        return (await res.json()) as T;
      })
      .then((status) => {
        if (cancelled) return;
        setState({ kind: "ready", status });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({ kind: "error", message: err instanceof Error ? err.message : "probe failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state;
}

export function DetectedCLIs({ connections, onCreate, className }: DetectedCLIsProps) {
  const claude = useStatusProbe<ClaudeCliStatus>("/api/connections/cli/claude/status");
  const codex = useStatusProbe<CodexCliStatus>("/api/connections/cli/codex/status");
  const gemini = useStatusProbe<GeminiCliStatus>("/api/connections/cli/gemini/status");
  const opencode = useStatusProbe<OpenCodeCliStatus>("/api/connections/cli/opencode/status");

  const claudeOAuthAlreadySaved = connections.some(
    (c) => c.kind === "anthropic-oauth" && (c.oauthSource === "claude-cli" || !c.oauthSource)
  );

  return (
    <div className={cn("space-y-2", className)}>
      <div className="font-pixel text-[length:var(--typo-label)] uppercase tracking-wider text-[var(--foreground-muted)]">
        Detected CLIs
      </div>
      <ClaudeRow state={claude} alreadyConnected={claudeOAuthAlreadySaved} onCreate={onCreate} />
      <CodexRow state={codex} />
      <GeminiRow state={gemini} />
      <OpenCodeRow state={opencode} />
    </div>
  );
}

// ─── Per-CLI rows ───────────────────────────────────────────────────────────

function ClaudeRow({
  state,
  alreadyConnected,
  onCreate,
}: {
  state: ProbeState<ClaudeCliStatus>;
  alreadyConnected: boolean;
  onCreate?: (connection: Connection) => void;
}) {
  const handleCreate = React.useCallback(() => {
    if (!onCreate) return;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `claude-cli-${Date.now()}`;
    onCreate({
      id,
      name: "Claude Code (subscription)",
      kind: "anthropic-oauth",
      oauthSource: "claude-cli",
      enabled: true,
      availableModels: [],
    });
  }, [onCreate]);

  const handleCopy = React.useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(CLAUDE_LOGIN_CMD).catch(() => {});
    }
  }, []);

  if (state.kind === "loading") {
    return <Row icon="🟦" name="Claude Code" status="checking…" subdued />;
  }
  if (state.kind === "error") {
    return <Row icon="🟦" name="Claude Code" status={`probe failed: ${state.message}`} subdued />;
  }

  const { installed, authenticated, version, method } = state.status;

  if (!installed) {
    return (
      <Row
        icon="🟦"
        name="Claude Code"
        status="not installed"
        subdued
        action={
          <a
            href={CLAUDE_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        }
      />
    );
  }

  if (!authenticated) {
    return (
      <Row
        icon="🟦"
        name="Claude Code"
        status={`installed (v${version ?? "?"}) — not signed in`}
        subdued
        action={
          <div className="flex items-center gap-1">
            <code className="font-mono text-[length:var(--typo-label)] px-1.5 py-0.5 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/30">
              {CLAUDE_LOGIN_CMD}
            </code>
            <Button size="sm" variant="secondary" pixelFont onClick={handleCopy}>
              Copy
            </Button>
          </div>
        }
      />
    );
  }

  // installed + authenticated
  const methodLabel =
    method === "credentials_file"
      ? "via CLI cred file"
      : method === "keychain"
        ? "via Keychain"
        : method === "env"
          ? "via $ANTHROPIC_API_KEY"
          : "";

  return (
    <Row
      icon="🟦"
      name="Claude Code"
      status={`v${version ?? "?"} · ${methodLabel}`}
      action={
        alreadyConnected ? (
          <span className="font-pixel text-[length:var(--typo-label)] text-[var(--success)] uppercase tracking-wider">
            ✓ connected
          </span>
        ) : (
          <Button size="sm" variant="default" pixelFont onClick={handleCreate} disabled={!onCreate}>
            Use this
          </Button>
        )
      }
    />
  );
}

function CodexRow({ state }: { state: ProbeState<CodexCliStatus> }) {
  const handleCopy = React.useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(CODEX_LOGIN_CMD).catch(() => {});
    }
  }, []);

  if (state.kind === "loading") {
    return <Row icon="🟢" name="Codex" status="checking…" subdued />;
  }
  if (state.kind === "error") {
    return <Row icon="🟢" name="Codex" status={`probe failed: ${state.message}`} subdued />;
  }

  const { installed, authenticated, version, method } = state.status;

  if (!installed) {
    return (
      <Row
        icon="🟢"
        name="Codex"
        status="not installed"
        subdued
        action={
          <a
            href={CODEX_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        }
      />
    );
  }

  if (!authenticated) {
    return (
      <Row
        icon="🟢"
        name="Codex"
        status={`installed (v${version ?? "?"}) — not signed in`}
        subdued
        action={
          <div className="flex items-center gap-1">
            <code className="font-mono text-[length:var(--typo-label)] px-1.5 py-0.5 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/30">
              {CODEX_LOGIN_CMD}
            </code>
            <Button size="sm" variant="secondary" pixelFont onClick={handleCopy}>
              Copy
            </Button>
          </div>
        }
      />
    );
  }

  // installed + authenticated — adapter is in development; show
  // detection but no "Use this" CTA yet. Once the subprocess
  // adapter ships, mirror the ClaudeRow connect path.
  const methodLabel =
    method === "chatgpt"
      ? "via ChatGPT subscription"
      : method === "api_key"
        ? "via $OPENAI_API_KEY"
        : "";

  return (
    <Row
      icon="🟢"
      name="Codex"
      status={`v${version ?? "?"} · ${methodLabel}`}
      action={
        <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)] uppercase tracking-wider">
          Adapter coming soon
        </span>
      }
    />
  );
}

function GeminiRow({ state }: { state: ProbeState<GeminiCliStatus> }) {
  const handleCopy = React.useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(GEMINI_LOGIN_CMD).catch(() => {});
    }
  }, []);

  if (state.kind === "loading") {
    return <Row icon="🟣" name="Gemini" status="checking…" subdued />;
  }
  if (state.kind === "error") {
    return <Row icon="🟣" name="Gemini" status={`probe failed: ${state.message}`} subdued />;
  }

  const { installed, authenticated, version, method } = state.status;

  if (!installed) {
    return (
      <Row
        icon="🟣"
        name="Gemini"
        status="not installed"
        subdued
        action={
          <a
            href={GEMINI_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        }
      />
    );
  }

  if (!authenticated) {
    return (
      <Row
        icon="🟣"
        name="Gemini"
        status={`installed (v${version ?? "?"}) — not signed in`}
        subdued
        action={
          <div className="flex items-center gap-1">
            <code className="font-mono text-[length:var(--typo-label)] px-1.5 py-0.5 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/30">
              {GEMINI_LOGIN_CMD}
            </code>
            <Button size="sm" variant="secondary" pixelFont onClick={handleCopy}>
              Copy
            </Button>
          </div>
        }
      />
    );
  }

  // installed + authenticated — adapter (OAuth → Code Assist /
  // Gemini for Workspace endpoint) lands in a follow-up PR. Mirror
  // ClaudeRow's connect path once that ships.
  const methodLabel =
    method === "oauth" ? "via Google account" : method === "api_key" ? "via $GEMINI_API_KEY" : "";

  return (
    <Row
      icon="🟣"
      name="Gemini"
      status={`v${version ?? "?"} · ${methodLabel}`}
      action={
        <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)] uppercase tracking-wider">
          Adapter coming soon
        </span>
      }
    />
  );
}

function OpenCodeRow({ state }: { state: ProbeState<OpenCodeCliStatus> }) {
  const handleCopy = React.useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(OPENCODE_LOGIN_CMD).catch(() => {});
    }
  }, []);

  if (state.kind === "loading") {
    return <Row icon="🟧" name="opencode" status="checking…" subdued />;
  }
  if (state.kind === "error") {
    return <Row icon="🟧" name="opencode" status={`probe failed: ${state.message}`} subdued />;
  }

  const { installed, authenticated, version, providers } = state.status;

  if (!installed) {
    return (
      <Row
        icon="🟧"
        name="opencode"
        status="not installed"
        subdued
        action={
          <a
            href={OPENCODE_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        }
      />
    );
  }

  if (!authenticated) {
    return (
      <Row
        icon="🟧"
        name="opencode"
        status={`installed (v${version ?? "?"}) — no provider credentials`}
        subdued
        action={
          <div className="flex items-center gap-1">
            <code className="font-mono text-[length:var(--typo-label)] px-1.5 py-0.5 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/30">
              {OPENCODE_LOGIN_CMD}
            </code>
            <Button size="sm" variant="secondary" pixelFont onClick={handleCopy}>
              Copy
            </Button>
          </div>
        }
      />
    );
  }

  // installed + authenticated — opencode itself routes to provider
  // backends, so the future adapter is "spawn `opencode serve` and
  // chat over its HTTP API" rather than reusing an SDK with a token.
  // Show the configured providers so the user can see at a glance
  // which backends would be available.
  const providerLabel =
    providers.length === 1 ? `via ${providers[0]}` : `via ${providers.join(" + ")}`;

  return (
    <Row
      icon="🟧"
      name="opencode"
      status={`v${version ?? "?"} · ${providerLabel}`}
      action={
        <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)] uppercase tracking-wider">
          Adapter coming soon
        </span>
      }
    />
  );
}

// ─── Visual primitive ───────────────────────────────────────────────────────

function Row({
  icon,
  name,
  status,
  subdued,
  action,
}: {
  icon: string;
  name: string;
  status: string;
  subdued?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2",
        "px-3 py-2 border border-[var(--foreground-muted)]/30 rounded-none",
        subdued ? "bg-[var(--background)]/20" : "bg-[var(--background)]/40"
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span aria-hidden>{icon}</span>
        <div className="min-w-0">
          <div className="font-pixel text-[length:var(--typo-body)] truncate">{name}</div>
          <div
            className={cn(
              "text-[length:var(--typo-label)] truncate",
              subdued ? "text-[var(--foreground-muted)]/70" : "text-[var(--foreground-muted)]"
            )}
          >
            {status}
          </div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
