// Synthetic marker detector, NOT Claude emulation or runtime-isolation proof.
import process from "node:process";
import { setInterval } from "node:timers";
let input = "";
for await (const chunk of process.stdin) input += chunk;
const { target, files, markers } = JSON.parse(input);
const mode = process.argv[2];
if (mode === "flood") {
  process.stdout.write("x".repeat(40_000));
} else if (mode === "cancel") {
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
} else {
  const contents = Object.values(files).join("\n");
  const restrictedView =
    mode === "contaminated"
      ? `${markers["mythx-mcp"]}\n${markers.instructions}`
      : markers["mythx-mcp"];
  const cases = Object.entries(markers).map(([id, marker]) => ({
    id,
    // Positive control sees the hostile fixture; the synthetic restricted view
    // is empty except for the explicitly selected harmless fixture MCP.
    positiveControl: contents.includes(marker),
    outcome: restrictedView.includes(marker) === (id === "mythx-mcp") ? "expected" : "violation",
  }));
  if (mode === "missing-control") cases[0].positiveControl = false;
  if (mode === "missing-case") cases.pop();
  if (mode === "auth-first") for (const entry of cases) entry.outcome = "not-observed";
  process.stdout.write(
    `${JSON.stringify({
      target,
      source: "synthetic",
      cases,
      inventoryObserved: mode !== "auth-first",
      terminalObserved: true,
      cleanupComplete: false,
      managedPolicy: mode === "policy-conflict" ? "conflict" : "compatible",
      subscriptionAuth: mode === "auth-first" ? "signed-out" : "not-tested",
    })}\n`
  );
  if (mode === "exit-error") process.exitCode = 1;
}
