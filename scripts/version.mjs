#!/usr/bin/env node
/* global process */
/**
 * Version bumper for the desktop app.
 *
 * Single source of truth: `apps/desktop/src-tauri/tauri.conf.json`.
 * `apps/desktop/package.json` is mirrored to it.
 *
 * Usage:
 *   node scripts/version.mjs            # patch bump (default)
 *   node scripts/version.mjs patch
 *   node scripts/version.mjs minor
 *   node scripts/version.mjs major
 *   node scripts/version.mjs 1.2.3      # explicit version
 *
 * Prints the new version to stdout (only the version, nothing else),
 * so workflows can capture it via `$(node scripts/version.mjs ...)`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TAURI_CONF = resolve(repoRoot, "apps/desktop/src-tauri/tauri.conf.json");
const DESKTOP_PKG = resolve(repoRoot, "apps/desktop/package.json");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, obj) {
  writeFileSync(path, JSON.stringify(obj, null, 2) + "\n");
}

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

function bumpSemver(current, kind) {
  const m = SEMVER_RE.exec(current);
  if (!m) throw new Error(`Cannot parse version: ${current}`);
  let [, major, minor, patch] = m.map(Number);
  if (kind === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === "minor") {
    minor += 1;
    patch = 0;
  } else if (kind === "patch") {
    patch += 1;
  } else {
    throw new Error(`Unknown bump kind: ${kind}`);
  }
  return `${major}.${minor}.${patch}`;
}

const arg = (process.argv[2] ?? "patch").trim();
const tauri = readJson(TAURI_CONF);
const desktop = readJson(DESKTOP_PKG);
const current = tauri.version;

const explicit = SEMVER_RE.test(arg);
const next = explicit ? arg : bumpSemver(current, arg);

tauri.version = next;
desktop.version = next;
writeJson(TAURI_CONF, tauri);
writeJson(DESKTOP_PKG, desktop);

process.stdout.write(next);
