import { describe, expect, it } from "vitest";
import {
  NativeOperationBudgetSchema,
  NativeScheduleRequestSchema,
} from "../operations.js";

const KEY = { provider: "claude-cli", runtimeId: "rt-1", profileId: "pf-1" } as const;

describe("NativeScheduleRequestSchema budget default", () => {
  it("fills the full budget when no budget is supplied", () => {
    const parsed = NativeScheduleRequestSchema.parse({
      key: KEY,
      role: "gm",
      operation: "text",
    });

    // The default must resolve to the fully-parsed budget — identical to
    // parsing an empty budget object through NativeOperationBudgetSchema.
    // This is what main produced, and it must be version-stable: zod 3
    // re-parses the default, zod 4 uses it verbatim, so the default value
    // itself has to carry every field.
    expect(parsed.budget).toEqual({
      queueTimeoutMs: 60_000,
      executionTimeoutMs: 60_000,
      maxInputBytes: 1_048_576,
      maxOutputBytes: 4_194_304,
      maxToolCalls: 12,
    });
    expect(parsed.budget).toEqual(NativeOperationBudgetSchema.parse({}));
  });

  it("keeps an explicitly supplied budget intact", () => {
    const parsed = NativeScheduleRequestSchema.parse({
      key: KEY,
      role: "player",
      operation: "structured",
      budget: {
        queueTimeoutMs: 1_000,
        executionTimeoutMs: 2_000,
        maxInputBytes: 1_024,
        maxOutputBytes: 2_048,
        maxToolCalls: 0,
      },
    });

    expect(parsed.budget).toEqual({
      queueTimeoutMs: 1_000,
      executionTimeoutMs: 2_000,
      maxInputBytes: 1_024,
      maxOutputBytes: 2_048,
      maxToolCalls: 0,
    });
  });
});
