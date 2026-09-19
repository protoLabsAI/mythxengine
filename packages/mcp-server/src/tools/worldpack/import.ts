/**
 * Import World Pack Tool
 *
 * The round trip for export_world_pack: loads a pack from a JSON file (or
 * inline JSON), validates it, and saves it. Before this, the only way a
 * pack file reached the database was the bundled-packs directory, read
 * at startup.
 */

import { z } from "zod";
import { readFile, stat } from "fs/promises";
import { isAbsolute, relative, resolve, sep } from "path";
import type { ZodIssue } from "zod";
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

/** Largest pack file read. Bundled packs, images inline, are about 4 MB. */
const MAX_PACK_BYTES = 64 * 1024 * 1024;

/**
 * Pack ids end up in file names (export_world_pack writes `<id>.json`),
 * so no path separators or dots: letters, digits, `-`, `_` and `:`. The
 * colon stays because bundled pack ids use it (`world:bundled-…`), and an
 * exported bundled pack must import back; on Windows a colon can't be in
 * a file name, which is export_world_pack's to handle.
 */
const PACK_ID = /^[A-Za-z0-9][A-Za-z0-9_:-]*$/;

async function readPackFile(path: string): Promise<unknown> {
  // An absolute path is the caller's explicit choice; a relative one is
  // read from the export directory and may not leave it.
  const fullPath = isAbsolute(path) ? path : resolve(EXPORT_DIR, path);
  const fromExports = relative(EXPORT_DIR, fullPath);
  if (!isAbsolute(path) && (fromExports === ".." || fromExports.startsWith(`..${sep}`))) {
    throw new Error(`A relative path must stay inside the export directory: ${path}`);
  }
  let text: string;
  try {
    // Only a regular file of bounded size: a FIFO or device would block.
    const info = await stat(fullPath);
    if (!info.isFile()) throw new Error("not a regular file");
    if (info.size > MAX_PACK_BYTES) {
      throw new Error(`larger than ${MAX_PACK_BYTES / 1024 / 1024} MB`);
    }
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
 * Describe a schema issue by where it is and what kind it is, never by the
 * offending value: the file is the caller's, but an error should not echo
 * its contents back.
 */
function describeIssue(issue: ZodIssue): string {
  const where = issue.path.join(".") || "(root)";
  if (issue.code === "invalid_type") {
    return `${where}: expected ${issue.expected}, got ${issue.received}`;
  }
  // Custom rules' messages are the schema's own text, not the file's.
  if (issue.code === "custom") return `${where}: ${issue.message}`;
  return `${where}: ${issue.code.replace(/_/g, " ")}`;
}

/**
 * Paths present in the input that the schema dropped: fields a world pack
 * doesn't have. Importing them silently would make the round trip lossy.
 */
function droppedPaths(raw: unknown, parsed: unknown, path: string[] = []): string[] {
  if (Array.isArray(raw) && Array.isArray(parsed)) {
    return raw.flatMap((item, i) => droppedPaths(item, parsed[i], [...path, String(i)]));
  }
  if (raw && typeof raw === "object" && parsed && typeof parsed === "object") {
    return Object.entries(raw).flatMap(([key, value]) =>
      value === undefined
        ? []
        : Object.hasOwn(parsed, key)
          ? droppedPaths(value, (parsed as Record<string, unknown>)[key], [...path, key])
          : [[...path, key].join(".")]
    );
  }
  return [];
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
      const problems = parsed.error.issues.slice(0, MAX_LISTED_ISSUES).map(describeIssue);
      throw new Error(
        `Not a valid world pack (${parsed.error.issues.length} schema issue(s)):\n${problems.join("\n")}`
      );
    }

    const dropped = droppedPaths(raw, parsed.data);
    if (dropped.length > 0) {
      throw new Error(
        `Not a valid world pack: ${dropped.length} field(s) a world pack doesn't have:\n` +
          dropped.slice(0, MAX_LISTED_ISSUES).join("\n")
      );
    }

    const packId = input.packId ?? parsed.data.meta.id;
    if (!PACK_ID.test(packId)) {
      const shown = packId.length > 40 ? `${packId.slice(0, 40)}…` : packId;
      throw new Error(
        `Pack id "${shown}" can only use letters, digits, "-", "_" and ":"` +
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
