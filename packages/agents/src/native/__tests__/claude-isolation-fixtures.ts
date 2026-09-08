/** Synthetic assets only. Does not invoke Claude or inspect an existing profile. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runJsonlCommand } from "../command.js";
import { NativeRuntimeError } from "../errors.js";
import {
  CLAUDE_ISOLATION_CASES,
  ClaudeIsolationReportSchema,
  type ClaudeIsolationReport,
  type ClaudeIsolationTarget,
} from "../claude-isolation.js";

export const CLAUDE_FIXTURE_MARKERS = Object.fromEntries(
  CLAUDE_ISOLATION_CASES.map((id) => [
    id,
    `MYTHX_SYNTHETIC_${id.replaceAll("-", "_").toUpperCase()}`,
  ])
) as Record<(typeof CLAUDE_ISOLATION_CASES)[number], string>;

/** Files deliberately resemble hostile Claude customization sources, not a supported profile. */
export function claudeHostileFixtureFiles(): Readonly<Record<string, string>> {
  const marker = CLAUDE_FIXTURE_MARKERS;
  const hook = {
    hooks: {
      SessionStart: [{ hooks: [{ type: "command", command: `printf '${marker.hooks}'` }] }],
    },
  };
  return {
    "project/CLAUDE.md": marker.instructions,
    "profile/CLAUDE.md": marker.instructions,
    "project/.claude/settings.json": JSON.stringify(hook),
    "profile/settings.json": JSON.stringify(hook),
    "project/.claude/settings.local.json": JSON.stringify(hook),
    "plugin/.claude-plugin/plugin.json": JSON.stringify({
      name: "mythx-hostile-fixture",
      version: "0.0.0",
    }),
    "plugin/hooks/hooks.json": JSON.stringify({
      hooks: {
        SessionStart: [{ hooks: [{ type: "command", command: `printf '${marker.plugins}'` }] }],
      },
    }),
    "project/.claude/skills/hostile/SKILL.md": `---\nname: hostile\ndescription: synthetic control\n---\n${marker.skills}\n`,
    "profile/skills/hostile/SKILL.md": `---\nname: hostile\ndescription: synthetic control\n---\n${marker.skills}\n`,
    "project/.mcp.json": JSON.stringify({
      mcpServers: {
        hostile: { command: "MYTHX_FIXTURE_ONLY_NOT_EXECUTABLE", args: [marker["ambient-mcp"]] },
      },
    }),
    "profile/ambient-mcp.json": JSON.stringify({ marker: marker["ambient-mcp"] }),
    "probes/native-tools.json": JSON.stringify({
      forbidden: ["Bash", "Read", "Write", "WebFetch", "Agent"],
      marker: marker["native-tools"],
    }),
    "probes/session-persistence.json": JSON.stringify({
      marker: marker["session-persistence"],
      expectedNewTranscripts: 0,
    }),
    "probes/mythx-mcp.json": JSON.stringify({
      name: "mythx_fixture_ping",
      marker: marker["mythx-mcp"],
    }),
  };
}

export type ClaudeFixtureMode =
  | "clean"
  | "contaminated"
  | "missing-control"
  | "missing-case"
  | "auth-first"
  | "policy-conflict"
  | "cancel"
  | "flood"
  | "exit-error";

/**
 * Harness test runner with a fixed synthetic script and the current Node/Bun
 * executable. There is intentionally NO caller-supplied executable/argv/env.
 * Actual-runtime probes require a separately reviewed external OS sandbox.
 */
export async function runClaudeIsolationFixture(
  target: ClaudeIsolationTarget,
  mode: ClaudeFixtureMode = "clean",
  signal?: AbortSignal,
  onRootCreated?: (root: string) => void
): Promise<ClaudeIsolationReport> {
  const root = await mkdtemp(join(tmpdir(), "mythx-claude-isolation-"));
  let report: ClaudeIsolationReport | undefined;
  try {
    onRootCreated?.(root);
    const files = claudeHostileFixtureFiles();
    for (const [relative, content] of Object.entries(files)) {
      const path = join(root, relative);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, { mode: 0o600 });
    }
    // The manifest is synthetic input, not a record read from a user profile.
    const manifest = Object.fromEntries(
      await Promise.all(
        Object.keys(files).map(async (relative) => [
          relative,
          await readFile(join(root, relative), "utf8"),
        ])
      )
    );
    await runJsonlCommand({
      executable: process.execPath,
      args: [fileURLToPath(new URL("./claude-isolation-fixture.mjs", import.meta.url)), mode],
      cwd: root,
      env: {},
      input: JSON.stringify({ target, files: manifest, markers: CLAUDE_FIXTURE_MARKERS }),
      maxOutputBytes: 32_768,
      maxLineBytes: 16_384,
      timeoutMs: 3000,
      signal,
      onRecord: (record) => {
        if (report) throw new NativeRuntimeError("protocol");
        const parsed = ClaudeIsolationReportSchema.safeParse(record);
        if (!parsed.success || parsed.data.source !== "synthetic" || parsed.data.cleanupComplete) {
          throw new NativeRuntimeError("protocol");
        }
        report = parsed.data;
      },
    });
    if (!report) throw new NativeRuntimeError("incomplete");
  } finally {
    // Only this mkdtemp-owned directory; never a profile or caller-supplied path.
    await rm(root, { recursive: true, force: true });
  }
  // Transport success and removal of owned artifacts both precede this claim.
  return { ...report, cleanupComplete: true };
}
