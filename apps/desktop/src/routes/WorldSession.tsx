import { Suspense } from "react";
import { GameMenuLayout } from "@/components/layouts";
import GameSessionClient from "@/app/(frontend)/world/[worldId]/session/[sessionId]/Client";

export default function WorldSessionPage() {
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
      <GameSessionClient />
    </Suspense>
  );
}
