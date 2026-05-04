import { NextResponse } from "next/server";
import { z } from "zod";
import { setRuntimeCredentials, getRuntimeApiKey, getRuntimeModel } from "@/server/credentials";

const CredentialsSchema = z.object({
  apiKey: z.string(),
  model: z.string(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const result = CredentialsSchema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  setRuntimeCredentials(result.data.apiKey, result.data.model);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const key = getRuntimeApiKey();
  return NextResponse.json({
    hasKey: !!key,
    model: getRuntimeModel() ?? null,
  });
}
