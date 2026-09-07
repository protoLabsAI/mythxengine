// Deterministic subprocess fixture. Never launches a provider or reads auth files.
import { spawn } from "node:child_process";
import process from "node:process";
import { Buffer } from "node:buffer";
import { setTimeout, setInterval } from "node:timers";

const mode = process.argv[2];
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
if (mode === "echo") {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  emit({ input, arg: process.argv[3], inherited: process.env.MYTHX_FIXTURE_SECRET ?? null });
} else if (mode === "unicode") {
  for (const byte of Buffer.from('{"text":"旅🦊"}\n')) {
    process.stdout.write(Buffer.from([byte]));
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
} else if (mode === "exit-error") {
  emit({ type: "result", subtype: "success", is_error: false, result: "provisional" });
  process.stderr.write("FAKE_PROVIDER_SECRET_MUST_NOT_ESCAPE");
  process.exitCode = 7;
} else if (mode === "truncated") {
  process.stdout.write('{"ok":true}');
} else if (mode === "invalid") {
  process.stdout.write("FAKE_PROVIDER_SECRET_NOT_JSON\n");
} else if (mode === "flood" || mode === "stderr-flood") {
  const stream = mode === "flood" ? process.stdout : process.stderr;
  stream.write(" ".repeat(65536));
} else if (mode === "hang") {
  process.on("SIGTERM", () => {});
  emit({ ready: true });
  setInterval(() => {}, 1000);
} else if (mode === "descendant" || mode === "descendant-pipes") {
  const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: mode === "descendant-pipes" ? ["ignore", "inherit", "inherit"] : "ignore",
  });
  descendant.unref();
  emit({ descendant: descendant.pid });
} else if (mode === "two-records") {
  process.stdout.write('{"n":1}\n{"n":2}\n');
} else {
  throw new Error("Unknown fixture mode");
}
