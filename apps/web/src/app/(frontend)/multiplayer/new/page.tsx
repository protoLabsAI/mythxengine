import { Suspense } from "react";
import { GameMenuLayout } from "@/components/layouts";
import MultiplayerWizardClient from "./MultiplayerWizardClient";

function LoadingFallback() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading...
          </span>
        </div>
      </div>
    </GameMenuLayout>
  );
}

export default function MultiplayerNewPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <MultiplayerWizardClient />
    </Suspense>
  );
}
