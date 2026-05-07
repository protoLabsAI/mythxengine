"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/contexts/DialogContext";

/**
 * GameMenuPanel — in-game menu content for the GameLogDrawer MENU tab.
 * Currently provides an "Exit to Home" action with a confirmation dialog.
 */
export function GameMenuPanel() {
  const router = useRouter();
  const confirm = useConfirm();

  const handleExitToHome = useCallback(async () => {
    const confirmed = await confirm(
      "Your progress is saved. You can resume from the home page.",
      {
        title: "Exit Game?",
        confirmText: "Exit",
        cancelText: "Cancel",
      }
    );
    if (confirmed) {
      router.push("/");
    }
  }, [confirm, router]);

  return (
    <div className="p-4 flex flex-col gap-3">
      <button
        type="button"
        onClick={handleExitToHome}
        className="w-full px-4 py-2 font-pixel text-xs tracking-wider text-left"
        style={{
          background: "var(--destructive, #991b1b)",
          color: "var(--destructive-foreground, #fff)",
          border: "2px solid var(--primary)",
        }}
      >
        Exit to Home
      </button>
    </div>
  );
}
