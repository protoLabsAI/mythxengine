import { Suspense } from "react";
import { ChatPageClient } from "@/app/(frontend)/chat/ChatPageClient";

export default function ChatPage() {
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
      <ChatPageClient />
    </Suspense>
  );
}
