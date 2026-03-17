import type { Metadata } from "next";
import { ChatPageClient } from "./ChatPageClient";

export const metadata: Metadata = {
  title: "Chat - MythxEngine",
  description: "AI-powered TTRPG assistant chat",
};

export default function ChatRoute() {
  return <ChatPageClient />;
}
