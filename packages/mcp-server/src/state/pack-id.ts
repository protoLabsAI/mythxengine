/**
 * Pack ids reach the filesystem
 *
 * A pack id names a directory under the books directory and a file in the
 * export directory, so it has to be a single safe path segment: no
 * separators, no dots, nothing that resolves upwards. The writers share
 * this guard rather than each input schema carrying its own (#840):
 * `getWorldBooksDir` for the book and rulebook writers, `export_world_pack`
 * before it writes `<id>.json`, and `import_world_pack` on the way in.
 *
 * The colon stays because bundled pack ids use it (`world:bundled-…`) and
 * an exported bundled pack must import back; a colon in a Windows file
 * name is `export_world_pack`'s problem, not this one's.
 */

export const PACK_ID = /^[A-Za-z0-9][A-Za-z0-9_:-]*$/;

/** True for an id that can safely be a path segment. */
export function isSafePackId(packId: string): boolean {
  return PACK_ID.test(packId);
}

/**
 * Refuse an id that can't be one, naming it back (trimmed, so a long or
 * pasted-in id doesn't fill the error).
 */
export function assertSafePackId(packId: string, hint = ""): void {
  if (isSafePackId(packId)) return;
  const shown = packId.length > 40 ? `${packId.slice(0, 40)}…` : packId;
  throw new Error(`Pack id "${shown}" can only use letters, digits, "-", "_" and ":"${hint}`);
}
