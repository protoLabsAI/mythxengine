/**
 * Import World Pack Tool
 *
 * The round trip for export_world_pack: loads a pack from a JSON file (or
 * inline JSON), validates it, and saves it. Before this, the only way a
 * pack file reached the database was the bundled-packs directory, read
 * at startup.
 */

import { z } from "zod";
import { readFile } from "fs/promises";
import { isAbsolute, resolve } from "path";
import type { MCPToolEntry } from "@mythxengine/types";
import { WorldContentPackSchema } from "@mythxengine/worlds";
import { worldPackManager } from "../../state/worldpacks.js";
import { clearRulesCache } from "../../state/rules.js";
import { EXPORT_DIR } from "../../config/paths.js";
import { validatePack } from "./validate.js";

const ImportWorldPackInput = z
  .object({
    path: z.string().min(1).optional(),
    pack: z.record(z.unknown()).optional(),
    packId: z.string().min(1).optional(),
    overwrite: z.boolean().default(false),
  })
  .refine((input) => (input.path === undefined) !== (input.pack === undefined), {
    message: "Pass exactly one of `path` or `pack`",
  });

/** Issues listed in the result; the counts always cover all of them. */
const MAX_LISTED_ISSUES = 20;

/**
 * Pack ids end up in file names (export_world_pack writes `<id>.json`),
 * so no path separators or dots: letters, digits, `-`, `_` and `:`. The
 * colon stays because bundled pack ids use it (`world:bundled-…`), and an
 * exported bundled pack must import back; on Windows a colon can't be in
 * a file name, which is export_world_pack's to handle.
 */
const PACK_ID = /^[A-Za-z0-9][A-Za-z0-9_:-]*$/;

async function readPackFile(path: string): Promise<unknown> {
  const fullPath = isAbsolute(path) ? path : resolve(EXPORT_DIR, path);
  let text: string;
  try {
    text = await readFile(fullPath, "utf-8");
  } catch (err) {
    throw new Error(`Cannot read ${fullPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${fullPath} is not valid JSON`);
  }
}

/**
 * import_world_pack tool
 */
export const importWorldPackTool: MCPToolEntry = {
  name: "import_world_pack",
  description:
    "Import a world pack from a JSON file (e.g. one written by export_world_pack) or inline JSON. " +
    "The pack must pass the world-pack schema and validate_world_pack's checks. " +
    "Refuses to replace an existing pack unless `overwrite: true`; pass `packId` to import under another id.",
  inputSchema: {
    type: "object",
    properties: {
      path: {
        type: "string",
        description:
          "Path to the pack's JSON file. A relative path is read from the export directory, where export_world_pack writes.",
      },
      pack: {
        type: "object",
        description: "The pack itself, instead of `path`",
      },
      packId: {
        type: "string",
        description: "Import under this id instead of the pack's meta.id (sets meta.id to match)",
      },
      overwrite: {
        type: "boolean",
        description: "Replace an existing pack with the same id (default false)",
      },
    },
  },
  handler: async (args: unknown) => {
    const input = ImportWorldPackInput.parse(args);

    const raw = input.path !== undefined ? await readPackFile(input.path) : input.pack;
    const parsed = WorldContentPackSchema.safeParse(raw);
    if (!parsed.success) {
      const problems = parsed.error.issues
        .slice(0, MAX_LISTED_ISSUES)
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
      throw new Error(
        `Not a valid world pack (${parsed.error.issues.length} schema issue(s)):\n${problems.join("\n")}`
      );
    }

    const packId = input.packId ?? parsed.data.meta.id;
    if (!PACK_ID.test(packId)) {
      throw new Error(
        `Pack id "${packId}" can only use letters, digits, "-", "_" and ":"` +
          (input.packId ? "" : "; pass packId to import it under another id")
      );
    }
    const pack = { ...parsed.data, meta: { ...parsed.data.meta, id: packId } };

    const validation = validatePack(pack);
    const errors = validation.issues.filter((issue) => issue.type === "error");
    if (errors.length > 0) {
      throw new Error(
        `World pack "${packId}" has ${errors.length} validation error(s):\n` +
          errors
            .slice(0, MAX_LISTED_ISSUES)
            .map((issue) => `${issue.path}: ${issue.message}`)
            .join("\n")
      );
    }

    const existing = await worldPackManager.get(packId);
    if (existing && !input.overwrite) {
      throw new Error(
        `World pack "${packId}" already exists. Pass overwrite: true to replace it, or packId to import it under another id.`
      );
    }

    await worldPackManager.save(packId, pack);
    // Rules are cached per pack id; a replaced pack may bring new ones.
    clearRulesCache(packId);

    const warnings = validation.issues.filter((issue) => issue.type === "warning");
    return {
      message: `World pack ${existing ? "replaced" : "imported"}: ${pack.meta.name}`,
      packId,
      name: pack.meta.name,
      action: existing ? "replaced" : "created",
      warningCount: warnings.length,
      warnings: warnings.slice(0, MAX_LISTED_ISSUES),
    };
  },
};

export const importTools = [importWorldPackTool];
