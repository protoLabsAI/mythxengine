import { describe, it, expect } from "vitest";
import {
  assertNoEnumKeyCollisions,
  generateCode,
  toEnumKey,
  type PromptInfo,
} from "../../scripts/prompt-codegen.js";

function prompt(name: string): PromptInfo {
  return { name, version: 1, type: "text", labels: ["production"], tags: ["rpg-mcp"] };
}

describe("toEnumKey", () => {
  it("strips the RPG MCP prefix and PascalCases the rest", () => {
    expect(toEnumKey("RPG MCP World Creator System")).toBe("WorldCreatorSystem");
  });

  it("prefixes a digit-leading key with _ so it is a valid identifier", () => {
    const key = toEnumKey("RPG MCP 2nd Act");
    expect(key).toBe("_2ndAct");
    expect(key).toMatch(/^[A-Za-z_$][A-Za-z0-9_$]*$/);
  });

  it("drops characters that are not valid in an identifier", () => {
    expect(toEnumKey("RPG MCP GM's Aside")).toBe("GmsAside");
    expect(toEnumKey("RPG MCP Scene-Cut (v2)")).toBe("ScenecutV2");
  });
});

describe("generateCode string literals", () => {
  const quoted = prompt("RPG MCP GM's Aside");

  it("escapes a quoted name in the enum value, union type and metadata key", () => {
    const code = generateCode([quoted]);
    expect(code).toContain(`GmsAside = ${JSON.stringify(quoted.name)},`);
    expect(code).toContain(`  | ${JSON.stringify(quoted.name)};`);
    expect(code).toContain(`  ${JSON.stringify(quoted.name)}: {`);
    expect(code).not.toContain("'RPG MCP GM's Aside'");
  });

  it("emits literals that round-trip to the original name", () => {
    const code = generateCode([prompt('RPG MCP Say "Hi" \\ Bye\'s')]);
    const value = /= (".*"),/.exec(code)?.[1];
    expect(value).toBeDefined();
    expect(JSON.parse(value ?? "")).toBe('RPG MCP Say "Hi" \\ Bye\'s');
  });
});

describe("enum key collisions", () => {
  // Differ only by case/spacing → same PascalCase key.
  const a = prompt("RPG MCP Frame GM");
  const b = prompt("RPG MCP frame gm");

  it("assertNoEnumKeyCollisions throws naming both prompts and the key", () => {
    expect(() => assertNoEnumKeyCollisions([a, b])).toThrow(
      'Enum key collision: "RPG MCP Frame GM" and "RPG MCP frame gm" both map to PromptName.FrameGm'
    );
  });

  it("generateCode refuses to emit a duplicate-member enum", () => {
    expect(() => generateCode([a, b])).toThrow(/RPG MCP Frame GM.*RPG MCP frame gm.*FrameGm/);
  });

  it("generateCode emits one enum member per distinct prompt", () => {
    const code = generateCode([a, prompt("RPG MCP World Creator System")]);
    expect(code).toContain('FrameGm = "RPG MCP Frame GM",');
    expect(code).toContain('WorldCreatorSystem = "RPG MCP World Creator System",');
  });
});
