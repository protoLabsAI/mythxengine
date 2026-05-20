#!/usr/bin/env node
/* global Buffer, console */
/**
 * Build-time emitter for dist/styles.css.
 *
 * Runs after `tsup` so it can import the compiled generator + a default
 * theme. Emits a single, theme-neutral stylesheet that:
 *   - declares the base token vars under :root
 *   - declares the utility classes (border-pixel, shadow-pixel-*, etc.)
 *   - declares every effect class with all five genre effects enabled
 *     (so consumers can adopt `.effect-scanlines`, `.effect-glitch`, etc.
 *      regardless of the active theme)
 *   - declares the active theme's runtime CSS-var block as a first-paint
 *     default (kingdom-quest / dark — apps can override via ThemeProvider)
 *
 * Consumers import this via `@mythxengine/glyphkit/styles`.
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, "..", "dist");

const { generateBaseCSS, generateThemeCSS, generateUtilityCSS, generateEffectCSS } = await import(
  join(distDir, "index.js")
);
const { kingdomQuestTheme } = await import(join(distDir, "index.js"));

// Force every effect on so consumers can adopt them without theme coupling.
const effectsTheme = {
  ...kingdomQuestTheme,
  pixel: {
    ...kingdomQuestTheme.pixel,
    effects: ["scanlines", "crt-glow", "vignette", "glitch"],
  },
};

const css = `/* @mythxengine/glyphkit — baseline stylesheet
 *
 * Auto-generated. Do not edit by hand.
 *
 * Pulls in base token defaults, utility classes, every genre effect, and
 * the kingdom-quest (fantasy) palette as a first-paint default. Wrap your
 * app in <ThemeProvider> to switch palettes at runtime.
 */

:root {
${generateBaseCSS()}
}

:root,
[data-theme="${kingdomQuestTheme.name}"] {
${generateThemeCSS(kingdomQuestTheme, "dark")}
}

${generateUtilityCSS()}
${generateEffectCSS(effectsTheme)}
`;

mkdirSync(distDir, { recursive: true });
writeFileSync(join(distDir, "styles.css"), css, "utf8");

const bytes = Buffer.byteLength(css, "utf8");
console.log(`dist/styles.css ${(bytes / 1024).toFixed(1)} KB`);
