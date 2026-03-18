import { Suspense } from "react";
import NewSoloClient from "@/app/(frontend)/solo/new/NewSoloClient";

export default function SoloNewPage() {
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
      <NewSoloClient />
    </Suspense>
  );
}
