import { NextResponse } from "next/server";
import { setRuntimeCredentials, getRuntimeApiKey, getRuntimeModel } from "@/server/credentials";

export async function POST(req: Request) {
  const { apiKey, model } = await req.json();
  setRuntimeCredentials(apiKey ?? "", model ?? "");
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const key = getRuntimeApiKey();
  return NextResponse.json({
    hasKey: !!key,
    model: getRuntimeModel() ?? null,
  });
}
