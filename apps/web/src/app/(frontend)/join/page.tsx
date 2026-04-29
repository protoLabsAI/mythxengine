import { redirect } from "next/navigation";
import { JoinSession } from "@/components/multiplayer/JoinSession";
import { flags } from "@/lib/flags";

interface JoinPageProps {
  searchParams: Promise<{
    /** Pre-filled session code (e.g. ?code=AB3X7Y) */
    code?: string;
    /** ID of the AI-controlled PC the joining player will take over */
    playerId?: string;
  }>;
}

/**
 * /join — public join page.
 *
 * Supports optional URL params so shared invite links can pre-fill the code
 * and link the new human player directly to a waiting PC:
 *
 *   /join?code=AB3X7Y&playerId=player-xxx
 */
export default async function JoinPage({ searchParams }: JoinPageProps) {
  if (!flags.multiplayer) redirect("/play");

  const params = await searchParams;
  const code = params.code;
  const targetPlayerId = params.playerId;

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[var(--background)]">
      <JoinSession initialJoinCode={code} targetPlayerId={targetPlayerId} autoNavigate />
    </main>
  );
}
