import type { Metadata } from "next";
import { Suspense } from "react";
import { ImageGenClient } from "./ImageGenClient";

export const metadata: Metadata = {
  title: "Image Gen | MythxEngine",
  description: "Generate RPG artwork with AI",
};

export default function ImageGenPage() {
  return (
    <Suspense>
      <ImageGenClient />
    </Suspense>
  );
}
