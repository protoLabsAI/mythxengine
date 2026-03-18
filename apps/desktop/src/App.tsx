/**
 * Desktop App — React Router SPA
 *
 * Mirrors the Next.js (frontend) route group from apps/web.
 * Components are imported from apps/web/src/ via Vite path aliases.
 */

import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SettingsProviders } from "@/app/(frontend)/SettingsProviders";

// Page components (lazy-loaded)
import { lazy, Suspense } from "react";

const HomePage = lazy(() => import("./routes/Home"));
const PlayPage = lazy(() => import("./routes/Play"));
const ChatPage = lazy(() => import("./routes/Chat"));
const WorldsPage = lazy(() => import("./routes/Worlds"));
const GeneratePage = lazy(() => import("./routes/Generate"));
const ImageGenPage = lazy(() => import("./routes/ImageGen"));
const SoloNewPage = lazy(() => import("./routes/SoloNew"));
const SoloSessionPage = lazy(() => import("./routes/SoloSession"));
const WorldPage = lazy(() => import("./routes/World"));
const WorldSessionPage = lazy(() => import("./routes/WorldSession"));

function Loading() {
  return (
    <div className="flex-1 flex items-center justify-center min-h-screen bg-[var(--background)]">
      <p className="font-pixel text-sm text-[var(--foreground-muted)] animate-pixel-pulse">
        Loading...
      </p>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="antialiased bg-[var(--background)] text-[var(--foreground)] min-h-screen">
        <SettingsProviders>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/play" element={<PlayPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/worlds" element={<WorldsPage />} />
              <Route path="/generate" element={<GeneratePage />} />
              <Route path="/image-gen" element={<ImageGenPage />} />
              <Route path="/solo/new" element={<SoloNewPage />} />
              <Route path="/solo/:sessionId" element={<SoloSessionPage />} />
              <Route path="/world/:worldId" element={<WorldPage />} />
              <Route path="/world/:worldId/session/:sessionId" element={<WorldSessionPage />} />
            </Routes>
          </Suspense>
        </SettingsProviders>
      </div>
    </BrowserRouter>
  );
}
