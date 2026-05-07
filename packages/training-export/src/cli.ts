#!/usr/bin/env node
/**
 * mythx-training CLI
 *
 * Commands:
 *   export  --db <path> [--since <date>] --out <file> [--install-id <id>]
 *   shape   --in <file> --format <openai-sft|dpo-pairs> --out <file>
 */

import { runExport } from "./export.js";
import { runShape, type ShapeFormat } from "./shape.js";

function usage(): void {
  console.error(`mythx-training — training data export CLI

Commands:
  export   Read gameplay_events from SQLite and write canonical JSONL
  shape    Read canonical JSONL and write format-specific training data

Usage:
  mythx-training export --db <path> [--since <iso-date>] --out <file> [--install-id <id>]
  mythx-training shape  --in <file> --format <openai-sft|dpo-pairs> --out <file>

Examples:
  mythx-training export --db ~/.mythxengine/mythx.db --since 2026-04-01 --out raw.jsonl
  mythx-training shape  --in raw.jsonl --format openai-sft --out openai-sft.jsonl
  mythx-training shape  --in raw.jsonl --format dpo-pairs  --out dpo.jsonl
`);
}

function parseArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args.set(key, next);
        i++;
      } else {
        args.set(key, "true");
      }
    }
  }
  return args;
}

async function main(): Promise<void> {
  const [, , command, ...rest] = process.argv;
  const args = parseArgs(rest);

  if (!command || command === "--help" || command === "-h") {
    usage();
    process.exit(0);
  }

  if (command === "export") {
    const db = args.get("db");
    const out = args.get("out");
    if (!db || !out) {
      console.error("Error: --db and --out are required for export\n");
      usage();
      process.exit(1);
    }
    await runExport({
      db,
      out,
      since: args.get("since"),
      installId: args.get("install-id"),
      log: console.error.bind(console),
    });
    return;
  }

  if (command === "shape") {
    const input = args.get("in");
    const format = args.get("format") as ShapeFormat | undefined;
    const out = args.get("out");

    if (!input || !format || !out) {
      console.error("Error: --in, --format, and --out are required for shape\n");
      usage();
      process.exit(1);
    }

    const validFormats: ShapeFormat[] = ["openai-sft", "dpo-pairs"];
    if (!validFormats.includes(format)) {
      console.error(`Error: unknown format "${format}". Valid formats: ${validFormats.join(", ")}\n`);
      process.exit(1);
    }

    await runShape({
      in: input,
      format,
      out,
      log: console.error.bind(console),
    });
    return;
  }

  console.error(`Error: unknown command "${command}"\n`);
  usage();
  process.exit(1);
}

main().catch((err: unknown) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
