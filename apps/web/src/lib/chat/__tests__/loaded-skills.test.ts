import { convertToModelMessages, type ModelMessage, type UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { loadedSkillsFromMessages } from "../loaded-skills";

async function history(output: unknown): Promise<ModelMessage[]> {
  return convertToModelMessages([
    {
      id: "assistant-1",
      role: "assistant",
      parts: [
        {
          type: "tool-load_skill",
          toolCallId: "skill-call",
          state: "output-available",
          input: { name: "combat-runner" },
          output,
        },
      ],
    } as UIMessage,
  ]);
}

describe("loadedSkillsFromMessages", () => {
  it("restores successful loads from the actual SDK JSON result envelope", async () => {
    const messages = await history({ status: "ok", name: "combat-runner", body: "Skill text" });
    expect([...loadedSkillsFromMessages(messages)]).toEqual(["combat-runner"]);
  });

  it.each([
    { status: "denied", name: "combat-runner" },
    { status: "error", name: "combat-runner" },
    { status: "ok", name: "engine-flows" },
    {},
    null,
  ])("does not admit a failed, malformed, or mismatched result: %j", async (output) => {
    expect(loadedSkillsFromMessages(await history(output)).size).toBe(0);
  });

  it("requires a matching load call and completed result", async () => {
    const messages = await history({ status: "ok", name: "combat-runner", body: "Skill text" });
    expect(loadedSkillsFromMessages(messages.slice(0, 1)).size).toBe(0);
    expect(loadedSkillsFromMessages(messages.slice(1)).size).toBe(0);
  });
});
