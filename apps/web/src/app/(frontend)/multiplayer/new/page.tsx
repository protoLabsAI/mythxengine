import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layouts";
import { flags } from "@/lib/flags";
import MultiplayerWizardClient from "./MultiplayerWizardClient";

function LoadingFallback() {
  return (
    <AppShell withSettings>
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading...
          </span>
        </div>
      </div>
    </AppShell>
  );
}

export default function MultiplayerNewPage() {
  if (!flags.multiplayer) redirect("/play");
  return (
    <Suspense fallback={<LoadingFallback />}>
      <MultiplayerWizardClient />
    </Suspense>
  );
}
