// Synthetic server only: no Next, app storage, profiles or provider imports.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readDesktopBootstrap, publishDesktopReadiness } from "../desktop-readiness";

const [mode, portString] = process.argv.slice(2);
const port = Number(portString);
const nonce = await readDesktopBootstrap("1", process.stdin);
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
  const server = createServer((_req, res) => res.end("synthetic"));
  server.on("error", () => process.exit(1));
  server.listen(port, "127.0.0.1", () => {
    publishDesktopReadiness(
      mode === "forge" ? "f".repeat(64) : nonce,
      server,
      process.stdout,
      process.pid
    );
    if (mode === "ready-exit") server.close(() => process.exit(0));
  });
}
