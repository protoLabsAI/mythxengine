/**
 * Route a frame turn's BOOKKEEP call away from the scripted GM model.
 *
 * BOOKKEEP runs on the same model as NARRATE (the gm-narrator role), after
 * the prose. Suites that script RESOLVE and NARRATE step by step would
 * otherwise see one extra, unscripted call at the end of every turn. The
 * router sends a BOOKKEEP prompt to `bookkeep` (by default a model that
 * records nothing) and everything else to `main`, so `main.doStreamCalls`
 * stays RESOLVE + NARRATE only.
 */

import { MockLanguageModelV3 } from "ai/test";

type StreamOptions = Parameters<MockLanguageModelV3["doStream"]>[0];
type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

/** The BOOKKEEP prompt's opening (buildBookkeepPrompt). */
const BOOKKEEP_LEAD = "Record the turn:";

export function isBookkeepCall(options: StreamOptions): boolean {
  return options.prompt.some(
    (message) =>
      message.role === "user" &&
      message.content.some((part) => part.type === "text" && part.text.startsWith(BOOKKEEP_LEAD))
  );
}

/** A model that ends at once with no text and no tool calls. */
export function silentModel(): MockLanguageModelV3 {
  return new MockLanguageModelV3({
    doStream: async () => {
      const parts: StreamPart[] = [
        { type: "stream-start", warnings: [] },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 0, text: 0, reasoning: 0 },
          },
        },
      ];
      return {
        stream: new ReadableStream<StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  });
}

export function withBookkeepModel(
  main: MockLanguageModelV3,
  bookkeep: MockLanguageModelV3 = silentModel()
): MockLanguageModelV3 {
  return new MockLanguageModelV3({
    provider: main.provider,
    modelId: main.modelId,
    doGenerate: (options) => main.doGenerate(options),
    doStream: (options) =>
      isBookkeepCall(options) ? bookkeep.doStream(options) : main.doStream(options),
  });
}
