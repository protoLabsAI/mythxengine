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
    expect(code).toContain("FrameGm = 'RPG MCP Frame GM',");
    expect(code).toContain("WorldCreatorSystem = 'RPG MCP World Creator System',");
  });
});
