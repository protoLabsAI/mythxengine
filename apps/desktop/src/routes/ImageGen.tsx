import { Suspense } from "react";
import { ImageGenClient } from "@/app/(frontend)/image-gen/ImageGenClient";

export default function ImageGenPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center min-h-screen">
          <p className="font-pixel text-sm text-[var(--foreground-muted)] animate-pixel-pulse">
            Loading...
          </p>
        </div>
      }
    >
      <ImageGenClient />
    </Suspense>
  );
}
