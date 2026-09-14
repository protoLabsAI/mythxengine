import { WorldMediaManager } from "../../managers/world-media-manager.js";
import { FileMediaManager } from "../../managers/media-manager.js";
import { withMediaLock } from "../../utils/media-lock.js";
import { join } from "node:path";

const [root, kind, mode] = process.argv.slice(2);
const manager = kind === "worlds" ? new WorldMediaManager(root) : new FileMediaManager(root);
const go = new Promise<void>((resolve) => process.once("message", () => resolve()));
if (mode === "hold") {
  await withMediaLock(join(root, kind, "shared", "media"), async () => {
    process.send?.("locked");
    await go;
  });
} else {
  process.send?.("ready");
  await go;
  await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      manager.save(
        "shared",
        {
          id: `child-${i}`,
          filename: `child-${i}.png`,
          mimeType: "image/png",
          createdAt: "2026-09-13T00:00:00.000Z",
        },
        Buffer.from(`child-${i}`)
      )
    )
  );
}
process.disconnect();
