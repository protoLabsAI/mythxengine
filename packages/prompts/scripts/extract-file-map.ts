/**
 * Extract FILE_MAP entries from langfuse-executor.ts source text.
 *
 * Shared between the codegen script (generate-prompt-types.ts) and its
 * tests. Kept as a pure function so the extraction regex can be exercised
 * against quote-style samples without running the generator.
 */

export interface FileMapEntry {
  /** Langfuse prompt name, e.g. "RPG MCP Deep Agent System" */
  name: string;
  /** Path under src/raw/ without the .md extension, e.g. "deep-agent/system" */
  path: string;
}

/**
 * Match: "Prompt Name": resolve(__dirname, "./path/to/file.md"),
 *
 * Accepts single- OR double-quoted strings (the repo's prettier config is
 * double quotes, but the map was historically single-quoted — the extractor
 * must survive either) and multi-line resolve() calls, which prettier
 * produces when an entry exceeds the print width.
 */
const FILE_MAP_ENTRY_REGEX =
  /(['"])([^'"]+)\1:\s*resolve\(\s*__dirname,\s*(['"])\.\/raw\/([^'"]+)\.md\3\s*\)/g;

export function extractFileMapEntries(source: string): FileMapEntry[] {
  return [...source.matchAll(FILE_MAP_ENTRY_REGEX)].map((match) => ({
    name: match[2],
    path: match[4],
  }));
}
