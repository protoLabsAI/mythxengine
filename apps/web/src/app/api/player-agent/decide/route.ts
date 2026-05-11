/**
 * POST /api/player-agent/decide
 *
 * Eval-time endpoint that wraps the player agent so the harness can
 * drive long-form autoplay sessions without depending on the AI SDK
 * directly. The harness owns conversation history; this endpoint is
 * stateless — request shape matches `PlayerAgentDecideInput`, response
 * carries the agent's next utterance only.
 *
 * Not surfaced in the product UI. If we ever expose an "AI plays my
 * character" mode, the route can stay where it is — only the auth /
 * rate-limit posture changes.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { decidePlayerAction } from "@/lib/player-agent";

const BodySchema = z.object({
  pc: z.object({
    name: z.string().min(1),
    archetype: z.string().min(1),
    background: z.string().optional(),
    drives: z.array(z.string()).optional(),
  }),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .default([]),
  gmNarration: z.string().min(1),
  worldPackId: z.string().optional(),
  modelOverride: z.string().optional(),
});

export async function POST(req: Request): Promise<Response> {
  let body: z.infer<typeof BodySchema>;
  try {
    const raw = await req.json();
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "invalid request", issues: parsed.error.issues },
        { status: 400 }
      );
    }
    body = parsed.data;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  try {
    const decision = await decidePlayerAction(body);
    return NextResponse.json(decision);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[player-agent/decide] failed:", message);
    return NextResponse.json(
      { error: "player agent failed", detail: message.slice(0, 500) },
      { status: 500 }
    );
  }
}
