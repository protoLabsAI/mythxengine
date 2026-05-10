"use client";

/**
 * QuickConnectWizard — first-run onboarding surface that turns a
 * detected CLI subscription into a one-click connection. Goal is to
 * collapse the "set up an LLM connection" step from "read the docs,
 * pick a provider, paste an API key" down to a single button click
 * for users who already pay for Claude Pro, ChatGPT Plus, Gemini
 * Advanced, or have opencode configured.
 *
 * Renders as a self-contained component:
 *   - On mount, calls GET /api/connections/cli/scan (one round-trip
 *     for all four CLIs).
 *   - Surfaces each detected+authenticated CLI as a card. Today only
 *     Claude has a working adapter — Codex/Gemini/opencode show a
 *     "Adapter coming soon" badge until #95/#96/#97 land.
 *   - Falls through to a secondary "Use an API key instead" CTA
 *     that hands off to the existing power-user settings flow.
 *
 * This component is presentation-only: it doesn't write to the
 * connections store itself. The parent (ConfigSetupGate in #94)
 * owns the actual connection persistence so the same wizard can be
 * used both inside the gate dialog and as a standalone first-run
 * page.
 */

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Connection } from "@mythxengine/agents/config";
import type { CliScanResult } from "@/app/api/connections/cli/scan/route";

export interface QuickConnectWizardProps {
  /**
   * Existing user-saved connections. Used to suppress the connect
   * CTA for any CLI whose connection is already in place (e.g. the
   * user already added Claude in a previous session).
   */
  existingConnections: Connection[];
  /**
   * Called when the user clicks "Use this" on a CLI whose adapter is
   * ready (currently only Claude Code). Parent persists the
   * connection and decides what to do next (close gate, navigate, …).
   */
  onConnect: (connection: Connection) => void;
  /**
   * Called when the user picks the manual / API-key fallback. Parent
   * usually opens the Settings → Connections tab.
   */
  onUseApiKey: () => void;
  className?: string;
}

type ScanState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; result: CliScanResult };

const CLAUDE_INSTALL_URL = "https://docs.claude.com/en/docs/claude-code/quickstart";
const CODEX_INSTALL_URL = "https://github.com/openai/codex";
const GEMINI_INSTALL_URL = "https://github.com/google-gemini/gemini-cli";
const OPENCODE_INSTALL_URL = "https://opencode.ai/docs";

export function QuickConnectWizard({
  existingConnections,
  onConnect,
  onUseApiKey,
  className,
}: QuickConnectWizardProps) {
  const [state, setState] = React.useState<ScanState>({ kind: "loading" });

  React.useEffect(() => {
    // AbortController instead of a boolean guard so a Strict-mode
    // remount actually cancels the fetch (and the CLI-detection
    // work behind it) rather than letting two probes race.
    const controller = new AbortController();
    fetch("/api/connections/cli/scan", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`scan failed: status ${res.status}`);
        return (await res.json()) as CliScanResult;
      })
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ kind: "ready", result });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "scan failed",
        });
      });
    return () => {
      controller.abort();
    };
  }, []);

  const claudeAlreadyConnected = existingConnections.some(
    (c) => c.kind === "anthropic-oauth" && (c.oauthSource === "claude-cli" || !c.oauthSource)
  );

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <header className="flex flex-col gap-1">
        <h2 className="font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider text-[var(--foreground)]">
          Quick connect
        </h2>
        <p className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] leading-relaxed">
          Use a subscription you already pay for. We&rsquo;ll re-use the same login your CLI uses —
          no API key needed.
        </p>
      </header>

      {state.kind === "loading" && <ScanSkeleton />}
      {state.kind === "error" && (
        <div
          className={cn(
            "px-3 py-2 border border-[var(--accent)]/40 bg-[var(--accent)]/5",
            "text-[length:var(--typo-label)] text-[var(--foreground-secondary)]"
          )}
        >
          Couldn&rsquo;t scan local CLIs: {state.message}. Use an API key below to continue.
        </div>
      )}
      {state.kind === "ready" && (
        <div className="flex flex-col gap-2">
          <ClaudeCard
            status={state.result.claude}
            alreadyConnected={claudeAlreadyConnected}
            onConnect={onConnect}
          />
          <ComingSoonCard
            icon="🟢"
            name="Codex (ChatGPT)"
            installed={state.result.codex.installed}
            authenticated={state.result.codex.authenticated}
            version={state.result.codex.version}
            installUrl={CODEX_INSTALL_URL}
            label={
              state.result.codex.method === "chatgpt"
                ? "via ChatGPT subscription"
                : state.result.codex.method === "api_key"
                  ? "via $OPENAI_API_KEY"
                  : ""
            }
          />
          <ComingSoonCard
            icon="🟣"
            name="Gemini"
            installed={state.result.gemini.installed}
            authenticated={state.result.gemini.authenticated}
            version={state.result.gemini.version}
            installUrl={GEMINI_INSTALL_URL}
            label={
              state.result.gemini.method === "oauth"
                ? "via Google account"
                : state.result.gemini.method === "api_key"
                  ? "via $GEMINI_API_KEY"
                  : ""
            }
          />
          <ComingSoonCard
            icon="🟧"
            name="opencode"
            installed={state.result.opencode.installed}
            authenticated={state.result.opencode.authenticated}
            version={state.result.opencode.version}
            installUrl={OPENCODE_INSTALL_URL}
            label={
              state.result.opencode.providers.length > 0
                ? `via ${state.result.opencode.providers.join(" + ")}`
                : ""
            }
          />
        </div>
      )}

      <footer className="flex items-center justify-between pt-2 border-t border-[var(--foreground-muted)]/20">
        <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          Already have an API key?
        </div>
        <Button size="sm" variant="secondary" pixelFont onClick={onUseApiKey}>
          Use an API key →
        </Button>
      </footer>
    </div>
  );
}

// ─── Cards ──────────────────────────────────────────────────────────────────

function ClaudeCard({
  status,
  alreadyConnected,
  onConnect,
}: {
  status: CliScanResult["claude"];
  alreadyConnected: boolean;
  onConnect: (c: Connection) => void;
}) {
  const handleConnect = React.useCallback(() => {
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `claude-cli-${Date.now()}`;
    onConnect({
      id,
      name: "Claude Code (subscription)",
      kind: "anthropic-oauth",
      oauthSource: "claude-cli",
      enabled: true,
      availableModels: [],
    });
  }, [onConnect]);

  const subtitle = !status.installed
    ? "Not installed on this machine"
    : !status.authenticated
      ? `Installed (v${status.version ?? "?"}) — run \`claude login\` first`
      : alreadyConnected
        ? `Already connected (v${status.version ?? "?"})`
        : `Detected v${status.version ?? "?"} — ready to connect`;

  const ctaDisabled = !status.installed || !status.authenticated || alreadyConnected;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 px-4 py-3",
        "border-2 rounded-none",
        // Highlight the primary card when it's actionable; mute it
        // otherwise so the user's eye doesn't get drawn to a
        // dead-end CTA.
        ctaDisabled
          ? "border-[var(--foreground-muted)]/30 bg-[var(--background)]/30"
          : "border-[var(--accent)] bg-[var(--accent)]/5 shadow-[2px_2px_0_#000]"
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span aria-hidden className="text-2xl">
          🟦
        </span>
        <div className="min-w-0">
          <div className="font-pixel text-[length:var(--typo-body)]">Claude Code</div>
          <div className="text-[length:var(--typo-label)] text-[var(--foreground-secondary)] truncate">
            {subtitle}
          </div>
        </div>
      </div>
      <div className="shrink-0">
        {alreadyConnected ? (
          <span className="font-pixel text-[length:var(--typo-label)] text-[var(--success)] uppercase tracking-wider">
            ✓ connected
          </span>
        ) : !status.installed ? (
          <a
            href={CLAUDE_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        ) : (
          <Button
            size="sm"
            variant="default"
            pixelFont
            onClick={handleConnect}
            disabled={ctaDisabled}
          >
            Use this
          </Button>
        )}
      </div>
    </div>
  );
}

function ComingSoonCard({
  icon,
  name,
  installed,
  authenticated,
  version,
  installUrl,
  label,
}: {
  icon: string;
  name: string;
  installed: boolean;
  authenticated: boolean;
  version: string | null;
  installUrl: string;
  label: string;
}) {
  const subtitle = !installed
    ? "Not installed"
    : !authenticated
      ? `Installed (v${version ?? "?"}) — not signed in`
      : `Detected v${version ?? "?"} ${label ? `· ${label}` : ""}`;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 px-4 py-3",
        "border border-[var(--foreground-muted)]/30 bg-[var(--background)]/20 rounded-none"
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span aria-hidden className="text-2xl">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="font-pixel text-[length:var(--typo-body)]">{name}</div>
          <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] truncate">
            {subtitle}
          </div>
        </div>
      </div>
      <div className="shrink-0">
        {!installed ? (
          <a
            href={installUrl}
            target="_blank"
            rel="noreferrer"
            className="font-pixel text-[length:var(--typo-label)] underline text-[var(--primary)] hover:text-[var(--accent)]"
          >
            install →
          </a>
        ) : (
          <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)] uppercase tracking-wider">
            Coming soon
          </span>
        )}
      </div>
    </div>
  );
}

function ScanSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={cn(
            "h-14 px-4 py-3 border border-[var(--foreground-muted)]/20 rounded-none",
            "bg-[var(--background)]/20 animate-pulse"
          )}
        />
      ))}
    </div>
  );
}
