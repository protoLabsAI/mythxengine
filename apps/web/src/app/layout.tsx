/**
 * Root Layout
 *
 * Minimal wrapper - actual layouts are in route groups:
 * - (frontend) - Main app with dark theme
 * - (payload) - Payload CMS admin
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
