#!/usr/bin/env node
/* global process */
/**
 * Version bumper for the desktop app.
 *
 * Sources of truth:
 *   - `apps/desktop/src-tauri/tauri.conf.json` — Tauri build version
 *   - existing `release-v*.*.*` git tags — release history
 *
 * Bumps from `max(tauri.version, latest release-v* tag)` so a manually
 * cut release tag never gets dropped on the floor by a stale
 * tauri.conf. `apps/desktop/package.json` is mirrored to whatever
 * version we land on.
 *
 * Usage:
 *   node scripts/version.mjs            # patch bump (default)
 *   node scripts/version.mjs patch
 *   node scripts/version.mjs minor
 *   node scripts/version.mjs major
 *   node scripts/version.mjs 1.2.3      # explicit version
 *
 * Prints only the new version to stdout (no trailing newline) so
 * workflows can capture it via `$(node scripts/version.mjs ...)`.
 *
 * Errors and exits non-zero if the resulting `release-v<version>` tag
 * already exists locally — protects against re-bumping into a tag
 * collision after a half-failed release run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TAURI_CONF = resolve(repoRoot, "apps/desktop/src-tauri/tauri.conf.json");
const DESKTOP_PKG = resolve(repoRoot, "apps/desktop/package.json");

const RELEASE_TAG_PREFIX = "release-v";
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, obj) {
  writeFileSync(path, JSON.stringify(obj, null, 2) + "\n");
}

function parseSemver(s) {
  const m = SEMVER_RE.exec(s);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3] };
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

function bumpSemver(current, kind) {
  const v = parseSemver(current);
  if (!v) throw new Error(`Cannot parse version: ${current}`);
  if (kind === "major") return `${v.major + 1}.0.0`;
  if (kind === "minor") return `${v.major}.${v.minor + 1}.0`;
  if (kind === "patch") return `${v.major}.${v.minor}.${v.patch + 1}`;
  throw new Error(`Unknown bump kind: ${kind}`);
}

function listReleaseTags() {
  // `git tag --list` returns lines; strip the `release-v` prefix and
  // keep only valid semver. Any matching tag with bad shape is ignored.
  let raw;
  try {
    raw = execFileSync("git", ["tag", "--list", `${RELEASE_TAG_PREFIX}*`], {
      cwd: repoRoot,
      encoding: "utf8",
    });
  } catch {
    return [];
  }
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(RELEASE_TAG_PREFIX))
    .map((s) => s.slice(RELEASE_TAG_PREFIX.length))
    .map((s) => ({ raw: s, parsed: parseSemver(s) }))
    .filter((x) => x.parsed !== null);
}

function tagExists(tag) {
  try {
    execFileSync("git", ["rev-parse", "--verify", `refs/tags/${tag}`], {
      cwd: repoRoot,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function pickBumpBase(tauriVersion) {
  const tauri = parseSemver(tauriVersion);
  if (!tauri) throw new Error(`tauri.conf.json has unparseable version: ${tauriVersion}`);

  const tags = listReleaseTags();
  if (tags.length === 0) return tauriVersion;

  const highestTag = tags.reduce((max, t) => (compareSemver(t.parsed, max.parsed) > 0 ? t : max));
  return compareSemver(highestTag.parsed, tauri) > 0 ? highestTag.raw : tauriVersion;
}

const arg = (process.argv[2] ?? "patch").trim();
const tauri = readJson(TAURI_CONF);
const desktop = readJson(DESKTOP_PKG);

const base = pickBumpBase(tauri.version);
const explicit = SEMVER_RE.test(arg);
const next = explicit ? arg : bumpSemver(base, arg);

const proposedTag = `${RELEASE_TAG_PREFIX}${next}`;
if (tagExists(proposedTag)) {
  process.stderr.write(
    `error: tag ${proposedTag} already exists; pass an explicit higher version (e.g. \`node scripts/version.mjs 0.3.0\`)\n`
  );
  process.exit(1);
}

tauri.version = next;
desktop.version = next;
writeJson(TAURI_CONF, tauri);
writeJson(DESKTOP_PKG, desktop);

process.stdout.write(next);
