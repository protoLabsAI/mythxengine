/**
 * Engine stress harness CLI (#709). Exercises: the CLI parser, the
 * stressor runner and the snapshot store — i.e. tool HANDLERS called
 * directly, offline. No adapter, frame executor, HTTP or browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionState } from "@mythxengine/types";
import {
  MAX_ITERATIONS,
  STRESSORS,
  exitCodeFor,
  main,
  makeStore,
  parseCli,
  runStress,
} from "../../../../scripts/engine-stress";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("engine stress CLI options", () => {
  it.each([
    [["--iterations", "0"]],
    [["--iterations", "-1"]],
    [["--iterations", "NaN"]],
    [["--iterations", "1.5"]],
    [["--iterations", "1e3"]],
    [["--iterations", "12abc"]],
    [["--iterations", ""]],
    [["--iterations", String(MAX_ITERATIONS + 1)]],
    [["--iterations"]],
    [["--iterations", "--verbose"]],
    [["--seed", "NaN"]],
    [["--seed", "-1"]],
    [["--seed", "4.2"]],
    [["--seed", "Infinity"]],
    [["--seed"]],
    [["--tool", "attak"]],
    [["--tool"]],
    [["--iteration", "5"]],
    [["stray"]],
  ])("rejects %j with a nonzero exit before running any work", async (argv) => {
    expect(() => parseCli(argv)).toThrow();
    expect(await main(argv)).toBe(2);
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining("iterations executed"));
  });

  it("accepts a valid request", () => {
    expect(parseCli(["--iterations", "7", "--seed", "0", "--tool", "attack"])).toEqual({
      iterations: 7,
      seed: 0,
      tool: "attack",
      verbose: false,
      help: false,
    });
  });
});

describe("engine stress executed work", () => {
  it("runs exactly the requested iterations for every stressor", async () => {
    const cli = parseCli(["--iterations", "3", "--seed", "11"]);
    const run = await runStress(cli);
    expect(run.results.map((r) => [r.name, r.executed])).toEqual(
      STRESSORS.map((name) => [name, 3])
    );
    expect(run.failures).toEqual([]);
    expect(exitCodeFor(cli, run)).toBe(0);
  });

  it("runs only the selected stressor", async () => {
    const cli = parseCli(["--iterations", "4", "--tool", "tick_clock"]);
    const run = await runStress(cli);
    expect(run.results.map((r) => [r.name, r.executed])).toEqual([["tick_clock", 4]]);
    expect(exitCodeFor(cli, run)).toBe(0);
  });

  it("never reports zero or short executed work as a pass", () => {
    const cli = parseCli(["--iterations", "5"]);
    expect(exitCodeFor(cli, { results: [], failures: [] })).toBe(2);
    expect(
      exitCodeFor(cli, {
        results: [{ name: "attack", executed: 0, failedIterations: 0, elapsedMs: 0 }],
        failures: [],
      })
    ).toBe(2);
    expect(
      exitCodeFor(cli, {
        results: [{ name: "attack", executed: 4, failedIterations: 0, elapsedMs: 0 }],
        failures: [],
      })
    ).toBe(2);
  });

  it("the full CLI exits 0 on a clean run and reports the executed total", async () => {
    expect(await main(["--iterations", "2", "--seed", "5"])).toBe(0);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining(`${2 * STRESSORS.length} iterations executed`)
    );
  });
});

describe("engine stress snapshot store", () => {
  function fixture(): SessionState {
    return {
      metadata: { id: "store", name: "Store", createdAt: "", updatedAt: "" },
      rng: { seed: 1, cursor: 0 },
      seq: 0,
      characters: {},
      npcs: {},
      enemies: {},
      notes: [],
      flags: [],
      worldState: {},
      deadlines: [],
      currentLocationId: null,
    } as unknown as SessionState;
  }

  it("an unsaved handler mutation does not appear persisted", async () => {
    const store = makeStore(fixture());
    const loaded = await store.ctx.sessions.get("store");
    loaded!.flags.push("unsaved");
    loaded!.rng.cursor = 9;
    expect(store.read().flags).toEqual([]);
    expect(store.read().rng.cursor).toBe(0);
  });

  it("a saved state is a snapshot, not a live reference", async () => {
    const store = makeStore(fixture());
    const loaded = await store.ctx.sessions.get("store");
    loaded!.flags.push("saved");
    await store.ctx.sessions.save(loaded!);
    loaded!.flags.push("after-save");
    expect(store.read().flags).toEqual(["saved"]);
  });

  it("mutate commits a detached draft", async () => {
    const store = makeStore(fixture());
    let draft: SessionState | undefined;
    await store.ctx.sessions.mutate("store", (state) => {
      state.flags.push("committed");
      draft = state;
    });
    draft!.flags.push("late");
    expect(store.read().flags).toEqual(["committed"]);
  });
});
