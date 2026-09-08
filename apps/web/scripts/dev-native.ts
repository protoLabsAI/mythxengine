import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  devNativeEnvironment,
  DevNativeLauncherError,
  startDevNativeLauncher,
} from "../src/server/native/dev-launcher";

// Explicit executable entry only: importing the library never starts an app.
// Keep late terminal failures contained even after the owned child has closed.
process.stderr.on("error", () => {
  process.exitCode = 1;
});
async function main(): Promise<void> {
  if (process.versions.node.split(".")[0] !== "22" || process.platform === "win32") {
    process.stderr.write("Native dev requires Node 22 on macOS or Linux.\n");
    process.exitCode = 1;
  } else if (!process.stdin.isTTY || !process.stderr.isTTY) {
    process.stderr.write("Native dev requires an interactive stdin and stderr terminal.\n");
    process.exitCode = 1;
  } else {
    const directory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.on("SIGINT", stop).on("SIGTERM", stop);
    try {
      const launch = startDevNativeLauncher({
        spawnChild: () =>
          spawn(process.execPath, ["--import=tsx", resolve(directory, "server.ts")], {
            cwd: directory,
            env: devNativeEnvironment(process.env),
            shell: false,
            detached: true,
            stdio: ["pipe", "pipe", "pipe"],
          }),
        input: process.stdin,
        output: process.stderr,
        signal: controller.signal,
      });
      await launch.closed;
    } catch (error) {
      const code = error instanceof DevNativeLauncherError ? error.code : "startup-failed";
      process.stderr.write(`Native dev stopped: ${code}. No existing listener was terminated.\n`);
      process.exitCode = 1;
    } finally {
      process.off("SIGINT", stop).off("SIGTERM", stop);
    }
  }
}
void main().catch(() => {
  process.exitCode = 1;
  process.stderr.write("Native dev stopped: startup-failed.\n", () => {});
});
