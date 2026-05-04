import { NextResponse } from "next/server";
import { getRuntimeApiKey } from "@/server/credentials";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const headerKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const apiKey = headerKey || getRuntimeApiKey() || process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ error: "No API key" }, { status: 401 });
  }

  const baseUrl = process.env.OPENAI_BASE_URL ?? "https://api.proto-labs.ai/v1";

  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "Gateway error", status: res.status },
        { status: res.status }
      );
    }

    const data = await res.json();
    const models: { id: string; name: string }[] = (data.data ?? []).map((m: { id: string }) => ({
      id: m.id,
      name: m.id,
    }));

    return NextResponse.json({ models });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return NextResponse.json({ error: "Gateway timed out" }, { status: 504 });
    }
    return NextResponse.json({ error: "Failed to fetch models" }, { status: 502 });
  }
}
