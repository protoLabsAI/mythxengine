"use client";

import { CopilotKit } from "@copilotkit/react-core";
import { ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * Generate a valid UUID v4
 */
function generateSessionId(): string {
  return crypto.randomUUID();
}

/**
 * CopilotKit provider with session-based threadId
 */
export function CopilotProvider({
  children,
  sessionId,
}: {
  children: ReactNode;
  sessionId: string;
}) {
  console.log("[CopilotProvider] Rendering with threadId:", sessionId);

  return (
    <CopilotKit
      runtimeUrl="/api/copilotkit"
      agent="rpgAgent"
      threadId={sessionId}
    >
      {children}
    </CopilotKit>
  );
}

/**
 * Hook to start a new session (generates new UUID and navigates)
 */
export function useNewSession(worldId: string) {
  const router = useRouter();

  return () => {
    const newSessionId = generateSessionId();
    router.push(`/world/${worldId}/session/${newSessionId}`);
  };
}
