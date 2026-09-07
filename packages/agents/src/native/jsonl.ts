import { NativeRuntimeError } from "./errors.js";

/** Strict JSONL framing. Never tries to repair truncated or non-JSON output. */
export class JsonlDecoder {
  private pending: Buffer = Buffer.alloc(0);
  private pendingBytes = 0;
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
    try {
      for (let index = 0; index < chunk.length; index++) {
        if (chunk[index] !== 10) continue;
        this.append(chunk.subarray(start, index));
        const text = this.decoder.decode(this.pending.subarray(0, this.pendingBytes));
        this.pendingBytes = 0;
        // Empty lines are not protocol records. CRLF is accepted.
        if (text.trim()) records.push(JSON.parse(text) as unknown);
        start = index + 1;
      }
      this.append(chunk.subarray(start));
      return records;
    } catch (error) {
      // Never allow a consumer that catches an error to resume a corrupted stream.
      this.ended = true;
      throw error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol");
    }
  }

  end(): void {
    if (this.ended) throw new NativeRuntimeError("protocol");
    this.ended = true;
    if (this.pendingBytes) throw new NativeRuntimeError("incomplete");
  }

  private append(bytes: Uint8Array): void {
    const needed = this.pendingBytes + bytes.length;
    if (needed > this.maxLineBytes) {
      throw new NativeRuntimeError("output_limit");
    }
    if (needed > this.pending.length) {
      // Geometric growth avoids copying the whole prefix for every tiny chunk.
      const capacity = Math.min(this.maxLineBytes, Math.max(needed, this.pending.length * 2, 64));
      const next = Buffer.allocUnsafe(capacity);
      this.pending.copy(next, 0, 0, this.pendingBytes);
      this.pending = next;
    }
    this.pending.set(bytes, this.pendingBytes);
    this.pendingBytes = needed;
  }
}
