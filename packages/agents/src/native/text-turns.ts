import { z } from "zod";
import { NativeRuntimeError } from "./errors.js";

const claudeEnvelope = z.object({
  type: z.string(),
  parent_tool_use_id: z.string().nullable().optional(),
});
const claudeResult = z.object({
  subtype: z.literal("success"),
  is_error: z.literal(false),
  result: z.string(),
});
const streamEvent = z.object({ event: z.object({ type: z.string() }) });
const deltaEnvelope = z.object({ event: z.object({ delta: z.object({ type: z.string() }) }) });
const textDelta = z.object({ event: z.object({ delta: z.object({ text: z.string() }) }) });
const rpcEnvelope = z.object({
  method: z.string(),
  id: z.union([z.string(), z.number()]).optional(),
  params: z.unknown(),
});
const correlation = z.object({ threadId: z.string(), turnId: z.string() });
const agentDelta = correlation.extend({ itemId: z.string(), delta: z.string() });
const itemEnvelope = correlation.extend({ item: z.object({ type: z.string() }).passthrough() });
const agentItem = z.object({ type: z.literal("agentMessage"), id: z.string(), text: z.string() });
const completion = z.object({
  threadId: z.string(),
  turn: z.object({ id: z.string(), status: z.string(), error: z.unknown() }),
});

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new NativeRuntimeError("protocol");
  return result.data;
}

/** Single-use text collector. A failure poisons the turn, even if a caller catches it. */
abstract class TextTurn {
  protected failed = false;
  protected completed = false;
  private bytes = 0;

  constructor(private readonly maxTextBytes = 1024 * 1024) {
    if (!Number.isSafeInteger(maxTextBytes) || maxTextBytes < 1) {
      throw new NativeRuntimeError("configuration");
    }
  }

  protected bounded(text: string): string {
    this.bytes += Math.max(1, Buffer.byteLength(text));
    if (this.bytes > this.maxTextBytes) throw new NativeRuntimeError("output_limit");
    return text;
  }

  protected acceptSafely(read: () => string | undefined): string | undefined {
    if (this.failed || this.completed) {
      this.failed = true;
      throw new NativeRuntimeError("protocol");
    }
    try {
      return read();
    } catch (error) {
      this.failed = true;
      throw error;
    }
  }

  protected requireComplete(): void {
    if (this.failed || !this.completed) throw new NativeRuntimeError("incomplete");
  }
}

/** Claude --print --output-format stream-json --verbose --include-partial-messages. */
export class ClaudeTextTurn extends TextTurn {
  private text = "";

  /** Returns only provisional root-assistant text deltas, never reasoning/tool/subagent text. */
  accept(value: unknown): string | undefined {
    return this.acceptSafely(() => {
      const envelope = parse(claudeEnvelope, value);
      if (envelope.parent_tool_use_id != null) return;
      if (envelope.type === "result") {
        const result = claudeResult.safeParse(value);
        if (!result.success) throw new NativeRuntimeError("provider");
        this.text = this.bounded(result.data.result);
        this.completed = true;
        return;
      }
      // Full assistant messages repeat the streamed deltas. Do not replay them.
      if (envelope.type !== "stream_event") return;
      if (parse(streamEvent, value).event.type !== "content_block_delta") return;
      if (parse(deltaEnvelope, value).event.delta.type !== "text_delta") return;
      return this.bounded(parse(textDelta, value).event.delta.text);
    });
  }

  /** A terminal result alone is insufficient: the print command must exit cleanly. */
  finish(exitCode: number | null): string {
    if (exitCode !== 0) {
      this.failed = true;
      throw new NativeRuntimeError("process");
    }
    this.requireComplete();
    return this.text;
  }
}

/**
 * One already-started Codex turn's notifications; NOT the RPC handshake/client.
 * Responses belong to the future RPC client, not this collector. Server requests
 * fail closed: no tool execution or permission approval is implemented here.
 */
export class CodexTextTurn extends TextTurn {
  private readonly items = new Map<string, string>();
  private readonly pendingItems = new Set<string>();

  constructor(
    private readonly threadId: string,
    private readonly turnId: string,
    maxTextBytes?: number
  ) {
    super(maxTextBytes);
    if (!threadId || !turnId) throw new NativeRuntimeError("configuration");
  }

  accept(value: unknown): string | undefined {
    return this.acceptSafely(() => {
      const event = parse(rpcEnvelope, value);
      if (event.id !== undefined) throw new NativeRuntimeError("provider");
      if (event.method === "turn/completed") {
        const result = parse(completion, event.params);
        if (result.threadId !== this.threadId || result.turn.id !== this.turnId) return;
        if (result.turn.status !== "completed" || result.turn.error != null) {
          throw new NativeRuntimeError("provider");
        }
        // Text is authoritative only after each item/completed notification.
        if (this.pendingItems.size) throw new NativeRuntimeError("incomplete");
        this.completed = true;
        return;
      }
      if (event.method === "item/agentMessage/delta") {
        const delta = parse(agentDelta, event.params);
        if (!this.matches(delta)) return;
        if (this.items.has(delta.itemId)) throw new NativeRuntimeError("protocol");
        this.pendingItems.add(delta.itemId);
        return this.bounded(delta.delta);
      }
      if (event.method === "item/completed") {
        const result = parse(itemEnvelope, event.params);
        if (!this.matches(result) || result.item.type !== "agentMessage") return;
        const item = parse(agentItem, result.item);
        if (this.items.has(item.id)) throw new NativeRuntimeError("protocol");
        this.items.set(item.id, this.bounded(item.text));
        this.pendingItems.delete(item.id);
      }
      // Reasoning, tool output, progress, and unrelated notification methods are not narration.
      return;
    });
  }

  finish(): string {
    this.requireComplete();
    return [...this.items.values()].join("\n\n");
  }

  private matches(value: z.infer<typeof correlation>): boolean {
    return value.threadId === this.threadId && value.turnId === this.turnId;
  }
}
