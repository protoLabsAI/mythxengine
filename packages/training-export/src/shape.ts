/**
 * Shape command: reads canonical raw JSONL, applies a format-specific
 * shaper, and writes output JSONL.
 *
 * Usage:
 *   mythx-training shape --in raw.jsonl --format openai-sft --out out.jsonl
 *   mythx-training shape --in raw.jsonl --format dpo-pairs  --out dpo.jsonl
 */

import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import type { TurnRecord } from "./types.js";
import { shapeOpenAISFT } from "./shapers/openai-sft.js";
import { shapeDPOPairs } from "./shapers/dpo-pairs.js";

export type ShapeFormat = "openai-sft" | "dpo-pairs";

export interface ShapeOptions {
  /** Input raw JSONL file (canonical TurnRecord lines). */
  in: string;
  /** Target format. */
  format: ShapeFormat;
  /** Output JSONL file path. */
  out: string;
  /** Log function for progress messages. */
  log?: (msg: string) => void;
}

export async function runShape(opts: ShapeOptions): Promise<void> {
  const log = opts.log ?? console.error.bind(console);

  const input = createReadStream(opts.in, { encoding: "utf-8" });
  const rl = createInterface({ input, crlfDelay: Infinity });
  const out = createWriteStream(opts.out, { encoding: "utf-8" });

  let linesIn = 0;
  let linesOut = 0;
  let parseErrors = 0;

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    linesIn++;
    let record: TurnRecord;
    try {
      record = JSON.parse(trimmed) as TurnRecord;
    } catch {
      parseErrors++;
      continue;
    }

    if (opts.format === "openai-sft") {
      const shaped = shapeOpenAISFT(record);
      if (shaped !== null) {
        out.write(JSON.stringify(shaped) + "\n");
        linesOut++;
      }
    } else if (opts.format === "dpo-pairs") {
      const pairs = shapeDPOPairs(record);
      for (const pair of pairs) {
        out.write(JSON.stringify(pair) + "\n");
        linesOut++;
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    out.end((err?: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });

  if (parseErrors > 0) {
    log(`Warning: ${parseErrors} line(s) could not be parsed and were skipped`);
  }
  log(`Processed ${linesIn} turn(s) → ${linesOut} output line(s) in ${opts.out}`);
}
