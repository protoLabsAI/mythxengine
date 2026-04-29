import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { ImageGenClient } from "./ImageGenClient";

export const metadata: Metadata = {
  title: "Image Gen | MythxEngine",
  description: "Generate RPG artwork with AI",
};

export default function ImageGenPage() {
  if (!flags.dev) redirect("/play");
  return (
    <Suspense>
      <ImageGenClient />
    </Suspense>
  );
}
