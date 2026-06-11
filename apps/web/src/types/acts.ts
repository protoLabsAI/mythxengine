/**
 * Client-safe act types
 *
 * Mirrors @mythxengine/storage Act/ActSummary types for use in client components.
 * Never import from @mythxengine/storage in client code — it depends on server-only sqlite drivers.
 */

import type { UIMessage } from "ai";

export type SummaryStatus = "none" | "pending" | "complete" | "failed";

export interface ActSummary {
  id: string;
  actNumber: number;
  title?: string;
  summary?: string;
  summaryStatus: SummaryStatus;
  keyEvents?: string[];
  messageCount: number;
  status: "active" | "closed";
  openedAt: string;
  closedAt?: string;
}

export interface ActFull extends ActSummary {
  sessionId: string;
  messages: UIMessage[];
}
