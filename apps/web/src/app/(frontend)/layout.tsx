import type { Metadata } from "next";

import "@copilotkit/react-ui/styles.css";
import { SettingsProviders } from "./SettingsProviders";

export const metadata: Metadata = {
  title: "MythxEngine - AI Game Master",
  description: "AI-powered tabletop RPG engine",
};

export default function FrontendLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="antialiased bg-[var(--background)] text-[var(--foreground)] min-h-screen">
      <SettingsProviders>{children}</SettingsProviders>
    </div>
  );
}
