import type { Metadata } from "next";

import "../globals.css";
import "@copilotkit/react-ui/styles.css";

export const metadata: Metadata = {
  title: "RPG MCP - AI Game Master",
  description: "AI-powered tabletop RPG experience with 80+ tools",
};

export default function FrontendLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-gray-900 text-gray-100">
        {children}
      </body>
    </html>
  );
}
