import { Suspense } from "react";
import { GameMenuLayout } from "@/components/layouts";
import SoloSessionClient from "@/app/(frontend)/solo/[sessionId]/Client";

export default function SoloSessionPage() {
  return (
    <Suspense
      fallback={
        <GameMenuLayout preset="retro">
          <div className="flex-1 flex items-center justify-center">
            <p className="font-pixel text-sm text-[var(--foreground-muted)] animate-pixel-pulse">
              Loading session...
            </p>
          </div>
        </GameMenuLayout>
      }
    >
      <SoloSessionClient />
    </Suspense>
  );
}
