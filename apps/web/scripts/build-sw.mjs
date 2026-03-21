#!/usr/bin/env node
/**
 * build-sw.mjs — Post-build service worker compiler
 *
 * Runs after `next build` to:
 *   1. Bundle src/app/sw.ts with esbuild (TypeScript + ESM → IIFE)
 *   2. Scan the Next.js build output and public/ for precacheable assets
 *   3. Inject the precache manifest into the bundled sw.js
 *
 * This runs as a separate process so it has zero impact on Next.js's
 * webpack module-ID allocation (unlike @serwist/next's InjectManifest
 * child compilation, which causes RSC client-reference ID mismatches in
 * Next.js 15).
 */

import * as esbuild from "esbuild";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const publicDir = path.join(appDir, "public");
const nextStaticDir = path.join(appDir, ".next", "static");
const swSrc = path.join(appDir, "src", "app", "sw.ts");
const swDest = path.join(publicDir, "sw.js");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function md5(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("md5").update(buf).digest("hex").slice(0, 8);
}

/** Recursively list files under `dir`, returning paths relative to `dir`. */
function walk(dir, relative = "") {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full, rel));
    } else {
      results.push({ rel, full });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// 1. Build precache manifest
// ---------------------------------------------------------------------------

const manifestEntries = [];

// — public/ assets (fonts, icons, html) ————————————————————————————————————
if (fs.existsSync(publicDir)) {
  for (const { rel, full } of walk(publicDir)) {
    // Skip generated SW artefacts and source maps
    if (
      rel === "sw.js" ||
      rel === "serwist-sw-manifest.json" ||
      rel.endsWith(".map") ||
      rel.endsWith(".json")
    )
      continue;
    // Only precache font + static asset types
    if (!/\.(woff2?|ttf|css|html)$/.test(rel)) continue;
    manifestEntries.push({
      url: "/" + rel.replace(/\\/g, "/"),
      revision: md5(full),
    });
  }
}

// — /_next/static/ chunks (JS + CSS) ————————————————————————————————————————
// These files already embed content hashes in their filenames, so revision=null.
if (fs.existsSync(nextStaticDir)) {
  for (const { rel } of walk(nextStaticDir)) {
    if (rel.endsWith(".map") || rel.endsWith(".json")) continue;
    if (!/\.(js|css)$/.test(rel)) continue;
    manifestEntries.push({
      url: "/_next/static/" + rel.replace(/\\/g, "/"),
      revision: null, // versioned by filename hash
    });
  }
}

console.log(` ○ (serwist) Precache manifest: ${manifestEntries.length} entries`);

// ---------------------------------------------------------------------------
// 2. Bundle sw.ts with esbuild (TypeScript → browser IIFE)
// ---------------------------------------------------------------------------

// Temporary file: sw.ts compiled but with placeholder still intact
const swTmp = swDest + ".tmp.js";

await esbuild.build({
  entryPoints: [swSrc],
  bundle: true,
  outfile: swTmp,
  format: "iife",
  target: ["chrome96", "firefox95", "safari16"],
  platform: "browser",
  treeShaking: true,
  // Don't replace self — keep it as the ServiceWorkerGlobalScope reference
  // esbuild leaves unknown globals (self.__SW_MANIFEST) as property accesses
  tsconfig: path.join(appDir, "tsconfig.json"),
});

// ---------------------------------------------------------------------------
// 3. Inject manifest into the compiled bundle
// ---------------------------------------------------------------------------

let compiled = fs.readFileSync(swTmp, "utf8");

const INJECTION_POINT = "self.__SW_MANIFEST";
const manifestJson = JSON.stringify(manifestEntries);

if (!compiled.includes(INJECTION_POINT)) {
  // esbuild may have minified/renamed — check for the minified form
  console.warn(
    `⚠ (serwist) Warning: '${INJECTION_POINT}' not found in compiled sw.js.` +
      " The precache manifest will not be injected."
  );
} else {
  compiled = compiled.replaceAll(INJECTION_POINT, manifestJson);
  console.log(` ✓ (serwist) Injected ${manifestEntries.length} precache entries`);
}

fs.writeFileSync(swDest, compiled, "utf8");
fs.unlinkSync(swTmp);

const size = fs.statSync(swDest).size;
console.log(` ✓ (serwist) public/sw.js written (${(size / 1024).toFixed(1)} KB)`);
