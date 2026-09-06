/**
 * Extract generated text from string, LangChain standard, or provider-native
 * message content. Reasoning, tool calls, and media are not generation output.
 * Join fragments verbatim so XML/JSON split across blocks is not altered.
 */
export function extractMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .map((block: unknown) => {
      if (typeof block === "string") return block;
      if (typeof block !== "object" || block === null) return "";
      if (!("type" in block) || !("text" in block)) return "";
      if (block.type !== "text" && block.type !== "output_text") return "";
      return typeof block.text === "string" ? block.text : "";
    })
    .join("");
}
