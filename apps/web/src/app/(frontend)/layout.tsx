import type { Metadata } from "next";

import { SettingsProviders } from "./SettingsProviders";
import { ServiceWorkerRegister } from "./ServiceWorkerRegister";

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
      <ServiceWorkerRegister />
      <SettingsProviders>{children}</SettingsProviders>
    </div>
  );
}
