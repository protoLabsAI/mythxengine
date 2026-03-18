import { Suspense } from "react";
import { GameMenuLayout } from "@/components/layouts";
import { PlayPageClient } from "@/app/(frontend)/play/Client";

export default function PlayPage() {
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
        <PlayPageClient />
      </Suspense>
    </GameMenuLayout>
  );
}
