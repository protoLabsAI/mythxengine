import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { ChatPageClient } from "./ChatPageClient";

export const metadata: Metadata = {
  title: "Chat - MythxEngine",
  description: "AI-powered TTRPG assistant chat",
};

export default function ChatRoute() {
  if (!flags.chat) redirect("/");
  return <ChatPageClient />;
}
