import { NextResponse } from "next/server";
import { z } from "zod";
import { setRuntimeCredentials, getRuntimeApiKey, getRuntimeModel } from "@/server/credentials";

// baseUrl flows directly into createOpenAI({ baseURL }) downstream. A typo
// at the boundary used to silently save bad state and break every AI call
// at runtime — validate as a URL here so the bad input fails the POST.
// Empty string explicitly clears the override (settings UI uses "" to mean
// "use the gateway default").
const BaseUrlSchema = z.union([z.string().url(), z.literal("")]).optional();

const CredentialsSchema = z.object({
  apiKey: z.string(),
  model: z.string(),
  baseUrl: BaseUrlSchema,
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
  setRuntimeCredentials(result.data.apiKey, result.data.model, result.data.baseUrl);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const key = getRuntimeApiKey();
  return NextResponse.json({
    hasKey: !!key,
    model: getRuntimeModel() ?? null,
  });
}
