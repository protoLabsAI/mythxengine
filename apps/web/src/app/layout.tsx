import "./globals.css";
import { Analytics } from "@/components/Analytics";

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
  return (
    <html lang="en">
      <head>
        <Analytics />
        <link rel="manifest" href="/manifest.json" />
      </head>
      <body>{children}</body>
    </html>
  );
}
