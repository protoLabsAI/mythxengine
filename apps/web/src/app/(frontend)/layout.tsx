import type { Metadata } from "next";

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
    <div className="antialiased bg-gray-900 text-gray-100 min-h-screen">
      {children}
    </div>
  );
}
