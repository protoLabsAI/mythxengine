"use client";

import "./globals.css";
import { Analytics } from "@/components/Analytics";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { SWUpdateToast } from "@/components/ui/sw-update-toast";
import { PWATitleBar } from "@/components/layouts/PWATitleBar";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useServiceWorker } from "@/hooks/useServiceWorker";
import { useEffect, useState } from "react";

/**
 * Root Layout
 *
 * Required wrapper with html/body tags for Next.js 15.
 * Route groups provide additional styling/metadata:
 * - (frontend) - Main app with dark theme
 * - (payload) - Payload CMS admin
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);
  const { updateAvailable, onUpdateClick, isLoading, error, onDismiss } = useServiceWorker();

  // Reset dismissed state when connectivity is restored so the banner
  // reappears on subsequent offline events (acceptance criterion).
  useEffect(() => {
    if (isOnline) {
      setDismissed(false);
    }
  }, [isOnline]);

  const isOffline = !isOnline && !dismissed;

  return (
    <html lang="en">
      <head>
        <Analytics />
        <link rel="manifest" href="/manifest.json" />
      </head>
      <body>
        <PWATitleBar appName="AutoMaker" />
        <OfflineBanner isOffline={isOffline} onDismiss={() => setDismissed(true)} />
        <SWUpdateToast
          isOpen={updateAvailable}
          onDismiss={onDismiss}
          onUpdate={onUpdateClick}
          isLoading={isLoading}
          error={error}
        />
        {children}
      </body>
    </html>
  );
}
