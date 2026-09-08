// Synthetic server only: no Next, app storage, profiles or provider imports.
import { createServer } from "node:http";
import { readDesktopBootstrap, publishDesktopReadiness } from "../desktop-readiness";

const [mode, portString] = process.argv.slice(2);
const port = Number(portString);
const nonce = await readDesktopBootstrap("1", process.stdin);
if (mode === "exit") process.exit(0);
if (mode === "hang") {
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
