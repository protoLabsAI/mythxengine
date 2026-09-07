import { NativeRuntimeError } from "./errors.js";

/** Strict JSONL framing. Never tries to repair truncated or non-JSON output. */
export class JsonlDecoder {
  private pending: Buffer = Buffer.alloc(0);
  private ended = false;
  private readonly decoder = new TextDecoder("utf-8", { fatal: true });

  constructor(private readonly maxLineBytes = 1024 * 1024) {
    if (!Number.isSafeInteger(maxLineBytes) || maxLineBytes < 1) {
      throw new NativeRuntimeError("configuration");
    }
  }

  push(chunk: Uint8Array): unknown[] {
    if (this.ended) throw new NativeRuntimeError("protocol");
    const records: unknown[] = [];
    let start = 0;
    for (let index = 0; index < chunk.length; index++) {
      if (chunk[index] !== 10) continue;
      const line = this.join(chunk.subarray(start, index));
      this.pending = Buffer.alloc(0);
      try {
        const text = this.decoder.decode(line);
        // Empty lines are not protocol records. CRLF is accepted.
        if (text.trim()) records.push(JSON.parse(text) as unknown);
      } catch {
        throw new NativeRuntimeError("protocol");
      }
      start = index + 1;
    }
    this.pending = this.join(chunk.subarray(start));
    return records;
  }

  end(): void {
    this.ended = true;
    if (this.pending.length) throw new NativeRuntimeError("incomplete");
  }

  private join(bytes: Uint8Array): Buffer {
    if (this.pending.length + bytes.length > this.maxLineBytes) {
      throw new NativeRuntimeError("output_limit");
    }
    return Buffer.concat([this.pending, bytes]);
  }
}
