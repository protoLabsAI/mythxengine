import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runJsonlCommand, type JsonlCommandOptions } from "../command.js";
import { ClaudeTextTurn } from "../text-turns.js";

const fixture = fileURLToPath(new URL("./command-fixture.mjs", import.meta.url));
const cwd = fileURLToPath(new URL(".", import.meta.url));
const command = (mode: string, overrides: Partial<JsonlCommandOptions> = {}) =>
  runJsonlCommand({
    executable: process.execPath,
    args: [fixture, mode],
    cwd,
    env: {},
    input: "",
    onRecord: () => {},
    timeoutMs: 3000,
    ...overrides,
  });

describe.skipIf(process.platform === "win32")("bounded native print command", () => {
  afterEach(() => {
    delete process.env.MYTHX_FIXTURE_SECRET;
  });

  it("passes stdin and literal arguments without inheriting parent secrets or using a shell", async () => {
    process.env.MYTHX_FIXTURE_SECRET = "FAKE_SECRET";
    const records: unknown[] = [];
    await command("echo", {
      args: [fixture, "echo", "$(false); literal"],
      input: "prompt\n旅",
      onRecord: (record) => records.push(record),
    });
    expect(records).toEqual([{ input: "prompt\n旅", arg: "$(false); literal", inherited: null }]);
  });

  it("can pass a deliberately selected environment variable", async () => {
    const records: unknown[] = [];
    await command("echo", {
      env: { MYTHX_FIXTURE_SECRET: "explicit" },
      onRecord: (record) => records.push(record),
    });
    expect(records).toEqual([{ input: "", inherited: "explicit" }]);
  });

  it("decodes streamed Unicode across process chunks", async () => {
    const records: unknown[] = [];
    await command("unicode", { onRecord: (record) => records.push(record) });
    expect(records).toEqual([{ text: "旅🦊" }]);
  });

  it("rejects exit failure even after a successful-looking provider result", async () => {
    const turn = new ClaudeTextTurn();
    await expect(
      command("exit-error", {
        onRecord: (record) => {
          turn.accept(record);
        },
      })
    ).rejects.toThrow("Native runtime failed: process");
  });

  it.each([
    ["truncated", "incomplete"],
    ["invalid", "protocol"],
    ["flood", "output_limit"],
    ["stderr-flood", "output_limit"],
  ])("bounds and validates %s", async (mode, error) => {
    await expect(command(mode, { maxOutputBytes: 1024 })).rejects.toThrow(
      `Native runtime failed: ${error}`
    );
  });

  it("kills an uncooperative child after the deadline", async () => {
    await expect(command("hang", { timeoutMs: 150 })).rejects.toThrow("timeout");
  });

  it("cancels an active process and stops delivering buffered records", async () => {
    const controller = new AbortController();
    const records: unknown[] = [];
    await expect(
      command("two-records", {
        signal: controller.signal,
        onRecord: (record) => {
          records.push(record);
          controller.abort();
        },
      })
    ).rejects.toThrow("aborted");
    expect(records).toEqual([{ n: 1 }]);
  });

  it("does not spawn when already aborted", async () => {
    await expect(command("echo", { signal: AbortSignal.abort() })).rejects.toThrow("aborted");
  });

  it("sanitizes spawn failures and consumer exceptions", async () => {
    await expect(command("echo", { args: ["FAKE_SECRET\0"] })).rejects.toThrow(
      "Native runtime failed: process"
    );
    await expect(command("echo", { executable: "/does-not-exist/mythx-fixture" })).rejects.toThrow(
      "Native runtime failed: process"
    );
    await expect(
      command("echo", {
        onRecord: () => {
          throw new Error("FAKE_SECRET");
        },
      })
    ).rejects.toThrow("Native runtime failed: protocol");
  });

  it.each([false, true])(
    "rejects async callbacks without unhandled rejection (throws: %s)",
    async (throws) => {
      let delivered = 0;
      await expect(
        command("two-records", {
          onRecord: async () => {
            delivered++;
            if (throws) throw new Error("FAKE_SECRET");
          },
        })
      ).rejects.toThrow("Native runtime failed: configuration");
      expect(delivered).toBe(1);
    }
  );

  it.each([
    { executable: "node" },
    { cwd: "." },
    { timeoutMs: 0 },
    { timeoutMs: Infinity },
    { timeoutMs: 600001 },
    { maxOutputBytes: 0 },
    { maxOutputBytes: 16 * 1024 * 1024 + 1 },
    { input: "x".repeat(1024 * 1024 + 1) },
  ])("rejects invalid configuration before spawning", async (options) => {
    await expect(command("echo", options)).rejects.toThrow("configuration");
  });

  it.each(["descendant", "descendant-pipes"])(
    "removes %s even when their parent exits successfully",
    async (mode) => {
      let pid: number | undefined;
      await command(mode, {
        onRecord: (record) => {
          if (
            typeof record === "object" &&
            record !== null &&
            "descendant" in record &&
            typeof record.descendant === "number"
          )
            pid = record.descendant;
        },
      });
      expect(pid).toBeTypeOf("number");
      // Reaping can lag delivery of SIGKILL. Bound the wait; never target an arbitrary PID.
      await expect
        .poll(
          () => {
            try {
              process.kill(pid!, 0);
              return false;
            } catch {
              return true;
            }
          },
          { timeout: 2000 }
        )
        .toBe(true);
    }
  );
});
