// Synthetic server only: no Next, app storage, profiles or provider imports.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readNativeBootstrap, publishNativeReadiness } from "../native/bootstrap";
import { createNativeControlHost } from "../native/control-host";
import { resolveServerBinding } from "../native/request-guard";
import { createNativeLifetimeShutdown } from "../native/shutdown";

const [mode, portString] = process.argv.slice(2);
const port = Number(portString);
const bootstrap = await readNativeBootstrap("desktop", process.stdin);
if (mode === "prepare-hang") {
  createNativeLifetimeShutdown(bootstrap!.signal, () => process.exit(0), 50);
  // Synthetic work holding the process alive while preparation never resolves.
  setInterval(() => {}, 1000);
  process.stderr.write("SYNTHETIC_PREP_STARTED\n");
  await new Promise<void>(() => {});
}
if (mode === "exit") process.exit(0);
if (mode === "inherit") {
  // Deliberately leave inherited writers alive after this parent exits. The
  // synthetic descendant owns a short self-exit deadline even if a test fails.
  const descendant = spawn(process.execPath, ["-e", "setTimeout(() => process.exit(0), 750)"], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  descendant.once("error", () => process.exit(1));
  descendant.once("spawn", () => process.exit(0));
} else if (mode === "hang") {
  setInterval(() => {}, 1000);
} else if (mode === "flood") {
  process.stderr.write("x".repeat(300_000));
  setInterval(() => {}, 1000);
} else {
  const control = createNativeControlHost(
    resolveServerBinding({ HOSTNAME: "127.0.0.1", PORT: String(port) }),
    bootstrap
  );
  const server = createServer(async (req, res) => {
    if (!(await control.handle(req, res))) res.end("synthetic");
  });
  bootstrap?.signal.addEventListener("abort", () => server.close(() => process.exit(0)), {
    once: true,
  });
  server.on("error", () => process.exit(1));
  server.listen(port, "127.0.0.1", () => {
    control.activate();
    publishNativeReadiness(
      mode === "forge" && bootstrap ? { ...bootstrap, nonce: "f".repeat(64) } : bootstrap,
      server,
      process.stdout,
      process.pid
    );
    if (mode === "ready-exit") server.close(() => process.exit(0));
  });
}
