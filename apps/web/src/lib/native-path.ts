/** Shared by the HTTP wrappers and service worker. Reserve aliases as well as
 * canonical paths so framework normalization cannot bypass the native boundary. */
export function isNativePath(target: string): boolean {
  let path = target.split("?")[0].split("#")[0];
  for (let pass = 0; pass < 4; pass++) {
    try {
      const decoded = decodeURIComponent(path);
      if (decoded === path) break;
      path = decoded;
    } catch {
      // A malformed UTF-8 suffix must not hide a valid ASCII native prefix.
      // This is conservative namespace reservation, not URL acceptance.
      const decoded = path.replace(/%([0-9a-f]{2})/gi, (_match, byte: string) =>
        String.fromCharCode(Number.parseInt(byte, 16))
      );
      if (decoded === path) break;
      path = decoded;
    }
  }
  path = path.replace(/\\/g, "/");
  // HTTP absolute-form targets are handled without trusting their authority.
  path = path.replace(/^https?:\/\/[^/]+/i, "");
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment.toLowerCase());
    // Conservatively reserve even a native prefix later removed by '..'.
    if (segments[0] === "api" && segments[1] === "native") return true;
  }
  return false;
}
