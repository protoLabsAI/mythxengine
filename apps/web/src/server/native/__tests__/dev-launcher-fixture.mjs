// Synthetic V2 peer; no Next, provider, sockets, profiles or credentials.
import process from "node:process";
import { Buffer } from "node:buffer";
import { createInterface } from "node:readline";
const mode = process.argv[2];
const input = createInterface({ input: process.stdin });
input.once("line", (line) => {
  const prefix = "MYTHX_NATIVE_START_V2 ";
  if (!line.startsWith(prefix) || Buffer.byteLength(line) + 1 > 512) process.exit(8);
  const startup = JSON.parse(line.slice(prefix.length));
  if (mode === "hang") {
    process.on("SIGTERM", () => {});
    return;
  }
  if (mode === "exit") {
    process.exit(1);
  }
  const proof = `MYTHX_NATIVE_READY_V2 ${startup.nonce} ${mode === "wrong-pid" ? process.pid + 1 : process.pid} 3001\n`;
  process.stdout.write(mode === "duplicate" ? proof + proof : proof);
});
input.once("close", () => process.exit(0));
