import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  tier?: string;
}

export async function GET() {
  try {
    const payload = await getPayload({ config });

    // Fetch all completed worlds from Payload
    const result = await payload.find({
      collection: "worlds",
      where: {
        // Only show worlds that have compiled data (generation complete)
        status: { in: ["draft", "published"] },
      },
      limit: 100,
      sort: "-createdAt",
    });

    const worlds: WorldSummary[] = [];

    for (const doc of result.docs) {
      // Only include worlds with compiled data
      if (!doc.compiled || typeof doc.compiled !== "object") {
        continue;
      }

      const compiled = doc.compiled as {
        meta?: {
          id?: string;
          name?: string;
          tagline?: string;
          settings?: { lethality?: string };
        };
      };

      worlds.push({
        id: doc.packId,
        name: compiled.meta?.name ?? doc.name ?? doc.packId,
        description: compiled.meta?.tagline ?? doc.tagline ?? undefined,
        tier: doc.tier ?? compiled.meta?.settings?.lethality,
      });
    }

    return NextResponse.json({ worlds });
  } catch (error) {
    console.error("Failed to list worlds:", error);
    return NextResponse.json({ worlds: [], error: "Failed to list worlds" }, { status: 500 });
  }
}
