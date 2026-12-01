/**
 * The bundled-packs manifest (`<BUNDLED_PACKS_DIR>/manifest.json`): which
 * worlds ship with this install. Shared by the first-run import and the
 * background scene-art bake.
 */

import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import { z } from "zod";

const ManifestPackSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  packFile: z.string(),
});

const ManifestSchema = z.object({
  version: z.string().optional(),
  packs: z.array(ManifestPackSchema),
});

export type ManifestPack = z.infer<typeof ManifestPackSchema>;

/**
 * The bundled packs dir and its manifest entries, or null when there is no
 * bundle (dev mode, no manifest) or the manifest can't be read — the latter
 * is logged, never thrown.
 */
export async function readBundledManifest(): Promise<{
  dir: string;
  packs: ManifestPack[];
} | null> {
  const dir = process.env.BUNDLED_PACKS_DIR;
  if (!dir) return null; // dev mode — no bundled packs

  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) return null;

  try {
    const raw = await readFile(manifestPath, "utf-8");
    return { dir, packs: ManifestSchema.parse(JSON.parse(raw)).packs };
  } catch (err) {
    console.error(
      `[bundled-packs] failed to read or validate ${manifestPath}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
