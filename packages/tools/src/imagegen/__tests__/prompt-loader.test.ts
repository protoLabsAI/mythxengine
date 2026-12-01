import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compileImagePrompt, getImageNegativePrompt } from "../prompt-loader.js";

// A packaged server bakes import.meta.url as the BUILD machine's path, so the
// desktop launcher points the loader at the staged templates via
// MYTHX_IMAGEGEN_TEMPLATES_DIR (#1350).
describe("prompt-loader templates dir", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mx-imagegen-templates-"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("reads templates from MYTHX_IMAGEGEN_TEMPLATES_DIR when set", () => {
    writeFileSync(join(dir, "scene.md"), "OVERRIDE {{STYLE_PREFIX}}, {{SUBJECT}}");
    writeFileSync(join(dir, "negative-scene.md"), "override negative");
    vi.stubEnv("MYTHX_IMAGEGEN_TEMPLATES_DIR", dir);

    expect(compileImagePrompt("scene", { STYLE_PREFIX: "pixel art", SUBJECT: "Wharf" })).toBe(
      "OVERRIDE pixel art, Wharf"
    );
    expect(getImageNegativePrompt("scene")).toBe("override negative");
  });

  it("falls back to the module's own templates when the override is unset", () => {
    vi.stubEnv("MYTHX_IMAGEGEN_TEMPLATES_DIR", "");

    const prompt = compileImagePrompt("scene", { STYLE_PREFIX: "pixel art", SUBJECT: "Wharf" });
    expect(prompt).toContain("Wharf");
    expect(prompt).not.toContain("OVERRIDE");
  });

  it("warns, naming the path, when the override dir is missing", () => {
    const missing = join(dir, "does-not-exist");
    vi.stubEnv("MYTHX_IMAGEGEN_TEMPLATES_DIR", missing);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => getImageNegativePrompt("item")).toThrow(/ENOENT/);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(missing));
  });
});
