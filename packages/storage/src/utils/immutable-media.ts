import { randomUUID } from "node:crypto";
import { link, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

/** Publish complete immutable bytes without ever replacing an existing URL. */
export async function writeImmutableMedia(
  directory: string,
  filename: string,
  data: Buffer
): Promise<string> {
  // Internal metadata and lock files must never be accepted as asset names.
  if (
    !filename ||
    basename(filename) !== filename ||
    filename.includes("\\") ||
    filename.startsWith(".") ||
    filename.toLowerCase() === "manifest.json"
  ) {
    throw new Error(`Invalid media asset filename: ${filename}`);
  }
  const target = join(directory, filename);
  const temporary = join(directory, `.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, data, { flag: "wx" });
    try {
      // link atomically publishes a complete file and refuses to overwrite.
      // Unlike rename, it cannot change the bytes at an existing public URL.
      await link(temporary, target);
    } catch (error) {
      if (
        !(typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST")
      ) {
        throw error;
      }
      // Identical-byte retries are safe. Reusing a filename for different
      // bytes is a producer bug and must fail before the manifest is changed.
      if (!(await readFile(target)).equals(data)) {
        throw new Error(`Media asset is immutable: ${filename}`, { cause: error });
      }
    }
    return target;
  } finally {
    await rm(temporary, { force: true });
  }
}
