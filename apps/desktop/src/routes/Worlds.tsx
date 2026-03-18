import { Suspense } from "react";
import { GameMenuLayout } from "@/components/layouts";
import WorldsClient from "@/app/(frontend)/worlds/WorldsClient";

export default function WorldsPage() {
  return (
    <GameMenuLayout preset="retro">
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center">
            <p className="font-pixel text-sm text-[var(--foreground-muted)] animate-pixel-pulse">
              Loading...
            </p>
          </div>
        }
      >
        <WorldsClient />
      </Suspense>
    </GameMenuLayout>
  );
}
