// Run with: bun packages/agents/src/native/__tests__/bun-smoke.ts
// Exercises Bun as BOTH the transport host and the fixture child. No provider calls.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { runJsonlCommand } from "../command.js";

const fixture = fileURLToPath(new URL("./command-fixture.mjs", import.meta.url));
const base = {
  executable: process.execPath,
  cwd: fileURLToPath(new URL(".", import.meta.url)),
  env: {},
  input: "",
  timeoutMs: 3000,
};
const records: unknown[] = [];
await runJsonlCommand({
  ...base,
  args: [fixture, "unicode"],
  onRecord: (record) => {
    records.push(record);
  },
});
assert.deepEqual(records, [{ text: "旅🦊" }]);

const controller = new AbortController();
await assert.rejects(
  runJsonlCommand({
    ...base,
    args: [fixture, "hang"],
    signal: controller.signal,
    onRecord: () => {
      controller.abort();
    },
  }),
  { code: "aborted" }
);
await assert.rejects(
  runJsonlCommand({ ...base, args: [fixture, "hang"], timeoutMs: 100, onRecord: () => {} }),
  { code: "timeout" }
);
await assert.rejects(
  runJsonlCommand({
    ...base,
    args: [fixture, "stderr-flood"],
    maxOutputBytes: 1024,
    onRecord: () => {},
  }),
  { code: "output_limit" }
);
await assert.rejects(
  runJsonlCommand({
    ...base,
    args: [fixture, "two-records"],
    onRecord: async () => {
      throw new Error("FAKE_SECRET");
    },
  }),
  { code: "configuration" }
);
await runJsonlCommand({ ...base, args: [fixture, "descendant-pipes"], onRecord: () => {} });
console.log(
  "Native transport Bun smoke passed: Unicode, abort, deadline, stderr limit, async rejection, inherited-pipe cleanup"
);
