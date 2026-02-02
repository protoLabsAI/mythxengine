# Solo Mode Architecture

Single-player experience with AI GM and party members.

## Overview

Solo mode (`/solo/[sessionId]`) is a simplified single-player experience where the player controls one character while AI handles the GM role and optional AI party members.

---

## Key Differences from Multiplayer

| Aspect | Multiplayer | Solo Mode |
|--------|-------------|-----------|
| GM | Human player | AI (LangGraph agent) |
| Other players | Human players | AI party members |
| Views | GM/Player/Shared | Player only |
| Controls | Role-based | Player actions only |
| UI | 3-column with tools | 2-column focused |
| Position/Effect | GM sets | AI handles internally |

---

## Solo Mode Layout

```
┌────────────────────────────────────────────────────────────────────┐
│ Header: Solo Mode | Character Name | Time                          │
├────────────────────────────────┬───────────────────────────────────┤
│ LEFT (w-72)                    │ RIGHT (flex-1)                    │
│                                │                                   │
│ ┌────────────────────────────┐ │ ┌───────────────────────────────┐ │
│ │ MY CHARACTER (detailed)    │ │ │ Narrative / Chat              │ │
│ │ - HP, Stress               │ │ │                               │ │
│ │ - Conditions               │ │ │ [Story unfolds here]          │ │
│ │ - Quick actions            │ │ │                               │ │
│ └────────────────────────────┘ │ │                               │ │
│                                │ └───────────────────────────────┘ │
│ ┌────────────────────────────┐ │                                   │
│ │ AI PARTY MEMBERS           │ │ ┌───────────────────────────────┐ │
│ │ - Name, HP (compact)       │ │ │ Outcome Panel                 │ │
│ │ - Current action hint      │ │ │ (recent rolls)                │ │
│ └────────────────────────────┘ │ └───────────────────────────────┘ │
│                                │                                   │
│ ┌────────────────────────────┐ │ ┌───────────────────────────────┐ │
│ │ COMBAT / SITUATION         │ │ │ Action Input                  │ │
│ │ - Current status           │ │ │ [What do you do?]             │ │
│ └────────────────────────────┘ │ └───────────────────────────────┘ │
└────────────────────────────────┴───────────────────────────────────┘
```

---

## SoloView Component

**File:** `apps/web/src/components/views/SoloView.tsx`

```typescript
interface SoloViewProps {
  sessionId: string;
  characterId: string;
  aiParty: Character[];
  chatComponent: React.ReactNode;
}

function SoloView({ sessionId, characterId, aiParty, chatComponent }) {
  const { character } = useCharacter(characterId);

  return (
    <div className="flex h-full">
      {/* Left: Character + AI Party + Situation */}
      <aside className="w-72 border-r overflow-y-auto">
        {/* My Character - Detailed */}
        <section className="p-4 border-b">
          <h2 className="text-sm font-semibold mb-2">My Character</h2>
          <CharacterCard
            character={character}
            variant="detailed"
            showStress
          />
        </section>

        {/* AI Party Members - Compact */}
        {aiParty.length > 0 && (
          <section className="p-4 border-b">
            <h2 className="text-sm font-semibold mb-2">Party</h2>
            <div className="space-y-2">
              {aiParty.map(member => (
                <AIPartyMemberCard key={member.id} character={member} />
              ))}
            </div>
          </section>
        )}

        {/* Combat/Situation Status */}
        <section className="p-4">
          <SituationPanel />
        </section>
      </aside>

      {/* Right: Narrative + Outcomes + Input */}
      <main className="flex-1 flex flex-col">
        {/* Narrative area */}
        <div className="flex-1 overflow-y-auto">
          {chatComponent}
        </div>

        {/* Outcome panel */}
        <OutcomePanel mode="player" playerId={characterId} />

        {/* Action input */}
        <div className="p-4 border-t">
          <ActionInput sessionId={sessionId} />
        </div>
      </main>

      <InterruptOverlay />
    </div>
  );
}
```

---

## AI Party Member Card

Compact display for AI-controlled party members:

```typescript
interface AIPartyMemberCardProps {
  character: Character;
}

function AIPartyMemberCard({ character }) {
  return (
    <div className="p-2 border rounded bg-[var(--color-primary-500)]/5">
      <div className="flex items-center justify-between">
        <span className="font-medium text-sm">{character.name}</span>
        <span className="text-xs text-gray-500">AI</span>
      </div>

      {/* Compact HP bar */}
      <HPBar
        current={character.hp.current}
        max={character.hp.max}
        variant="mini"
      />

      {/* Current action hint */}
      {character.currentAction && (
        <p className="text-xs text-gray-400 mt-1 italic">
          {character.currentAction}
        </p>
      )}
    </div>
  );
}
```

---

## Solo Mode Page

**File:** `apps/web/src/app/(frontend)/solo/[sessionId]/page.tsx`

```typescript
export default function SoloPage({ params }) {
  return (
    <Suspense fallback={<Loading />}>
      <SoloClient sessionId={params.sessionId} />
    </Suspense>
  );
}

function SoloClient({ sessionId }) {
  const { session, snapshot } = useSessionData(sessionId);
  const { userId } = useAuth();

  // Find player's character
  const myCharacter = session.characters.find(
    c => c.playerId === userId && !c.isAI
  );

  // Get AI party members
  const aiParty = session.characters.filter(c => c.isAI);

  if (!myCharacter) {
    return <CharacterCreation sessionId={sessionId} />;
  }

  return (
    <GameSessionProvider sessionId={sessionId} initialSnapshot={snapshot}>
      <SoloView
        sessionId={sessionId}
        characterId={myCharacter.id}
        aiParty={aiParty}
        chatComponent={<ChatInterface />}
      />
    </GameSessionProvider>
  );
}
```

---

## Solo Session Creation

When creating a solo session:

```typescript
interface CreateSoloSessionInput {
  worldPackId: string;
  playerCharacter: CharacterInput;
  aiPartySize: number; // 0-3
  aiGMPersona?: string;
}

async function createSoloSession(input: CreateSoloSessionInput) {
  // Validate aiPartySize
  if (
    !Number.isInteger(input.aiPartySize) ||
    input.aiPartySize < 0 ||
    input.aiPartySize > 3
  ) {
    throw new Error("aiPartySize must be an integer between 0 and 3");
  }

  const session = await createSession({
    worldPackId: input.worldPackId,
    mode: "solo",
    gmMode: "auto", // AI GM
  });

  // Create player character
  await createCharacter({
    sessionId: session.id,
    ...input.playerCharacter,
    isAI: false,
  });

  // Generate AI party members if requested
  for (let i = 0; i < input.aiPartySize; i++) {
    await generateAIPartyMember({
      sessionId: session.id,
      worldPackId: input.worldPackId,
    });
  }

  return session;
}
```

---

## AI GM Behavior

The AI GM in solo mode:

1. **Narrates the story** - Describes scenes, NPCs, environments
2. **Sets challenges** - Creates encounters, puzzles, social situations
3. **Determines outcomes** - Calls roll_test with appropriate position/effect
4. **Controls NPCs** - Plays all non-player characters
5. **Paces the game** - Suggests scene transitions, manages tension

Position/Effect is determined internally by the AI based on:
- Player's stated approach
- Fictional positioning
- Narrative tension
- Character abilities

---

## Solo Mode Components

| Component | Purpose |
|-----------|---------|
| `SoloView` | Main layout for solo play |
| `AIPartyMemberCard` | Compact display for AI characters |
| `SituationPanel` | Current combat/scene status |
| `ActionInput` | Player action entry |
| `CharacterCreation` | Initial character setup |

## Files to Create

| File | Purpose |
|------|---------|
| `apps/web/src/app/(frontend)/solo/[sessionId]/page.tsx` | Solo mode route |
| `apps/web/src/components/views/SoloView.tsx` | Solo mode layout |
| `apps/web/src/components/game/AIPartyMemberCard.tsx` | AI party display |
| `apps/web/src/components/game/SituationPanel.tsx` | Current status |
| `apps/web/src/components/game/ActionInput.tsx` | Player input |

---

## Comparison: Solo vs Multiplayer PlayerView

| Feature | Solo | Multiplayer Player |
|---------|------|-------------------|
| Layout | 2-column | 3-column |
| GM Tools | None | None |
| Party display | AI members | Human players |
| Stress visibility | Own only | Own only |
| Action input | Prominent | Via chat |
| Outcome panel | Inline | Sidebar |
