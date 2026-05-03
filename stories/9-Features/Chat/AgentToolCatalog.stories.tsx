import type { Meta, StoryObj } from "@storybook/react";
import React from "react";

// Display cards (12 fire-and-forget tools)
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { TestOutcomeCard } from "@/components/game-events/TestOutcomeCard";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";
import { CharacterUpdateCard } from "@/components/game-events/CharacterUpdateCard";
import { StressChangeCard } from "@/components/game-events/StressChangeCard";
import { ClockTickCard } from "@/components/game-events/ClockTickCard";
import { RestResultCard } from "@/components/game-events/RestResultCard";
import { InventoryChangeCard } from "@/components/game-events/InventoryChangeCard";
import { ImageCard } from "@/components/game-events/ImageCard";
import { PrivateRevealCard } from "@/components/game-events/PrivateRevealCard";

// Interactive stages (full-stage tools)
import { DialogueStage } from "@/components/stage/DialogueStage";

/**
 * Agent Tool Catalog — every dynamic component the agent can render
 * to the SoloView via a chat-stream tool call.
 *
 * **Use this page as the canonical reference** when:
 * - Authoring or editing the chat system prompt
 * - Adding a new server tool (decide whether it needs a `show*`
 *   companion, or whether to auto-render from output)
 * - Triaging "the agent forgot to render X" bug reports
 *
 * Source of truth for the underlying mappings:
 * - **Display tools** registered in
 *   `apps/web/src/lib/client-tools.ts`
 * - **Render dispatch** in
 *   `apps/web/src/components/chat/GameChatMessages.tsx`
 *   (DISPLAY_TOOLS, SERVER_DISPLAY_TOOLS, INTERACTIVE_TOOLS sets)
 * - **Full inventory write-up:**
 *   `docs/agent-dynamic-components-inventory.md`
 *
 * Three categories shown below:
 * 1. **Display** — agent calls `show*`, card renders from input args
 * 2. **Server-display** — server tool output auto-renders a card,
 *    no `show*` call needed
 * 3. **Interactive** — stream pauses, player input returned to agent
 */
const meta: Meta = {
  title: "9 Features/Chat/AgentToolCatalog",
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Canonical reference for every dynamic component the agent can render to SoloView. Display cards, server-display cards, and interactive stages — each with its tool name, trigger pattern, and a live render with fixture data.",
      },
    },
  },
};

export default meta;
type Story = StoryObj;

// ─── Catalog row ─────────────────────────────────────────────────

interface CatalogRowProps {
  toolName: string;
  category: "display" | "server-display" | "interactive";
  trigger: string;
  description: string;
  children: React.ReactNode;
}

function CatalogRow({ toolName, category, trigger, description, children }: CatalogRowProps) {
  const categoryColor =
    category === "display"
      ? "text-(--accent) border-(--accent)/40"
      : category === "server-display"
        ? "text-(--success) border-(--success)/40"
        : "text-(--primary) border-(--primary)/40";

  return (
    <div className="border-2 border-(--foreground-muted)/20 bg-(--surface) p-4 mb-6">
      <div className="flex items-baseline gap-3 mb-2 flex-wrap">
        <code className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
          {toolName}
        </code>
        <span
          className={`font-pixel text-[8px] uppercase tracking-wider px-2 py-0.5 border ${categoryColor}`}
        >
          {category}
        </span>
        <span className="font-pixel text-[10px] text-(--foreground-muted)">{trigger}</span>
      </div>
      <p className="text-[length:var(--typo-body)] text-(--foreground-secondary) mb-3">
        {description}
      </p>
      <div className="border-t border-(--foreground-muted)/20 pt-3">{children}</div>
    </div>
  );
}

function CategoryHeader({ title, count, hint }: { title: string; count: number; hint: string }) {
  return (
    <header className="mb-4 mt-8 first:mt-0">
      <h2 className="font-pixel text-2xl text-(--primary) mb-1">
        {title}{" "}
        <span className="font-pixel text-[length:var(--typo-body)] text-(--foreground-muted)">
          ({count})
        </span>
      </h2>
      <p className="text-[length:var(--typo-body)] text-(--foreground-muted)">{hint}</p>
    </header>
  );
}

// ─── The catalog ─────────────────────────────────────────────────

// Static SVG data URL — keeps story renders deterministic in the
// static Storybook build (an /api/... URL would 404 outside the app
// runtime). Renders as a labeled grey square that's unmistakably a
// placeholder.
const SAMPLE_PORTRAIT =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <rect width="200" height="200" fill="#2a2a2a"/>
      <text x="100" y="105" text-anchor="middle" fill="#8a8a8a" font-family="monospace" font-size="14">Portrait</text>
    </svg>`
  );

/**
 * Full catalog — all 18 chat-rendered tools grouped by category with
 * live cards and fixture data. Optimized for scanning: tool name is
 * code-formatted, category is a colored chip, trigger pattern is on
 * the same row, then the description and the live card.
 */
export const FullCatalog: Story = {
  render: () => (
    <div className="max-w-3xl mx-auto">
      <header className="mb-8 border-b-2 border-(--accent)/40 pb-4">
        <h1 className="font-pixel text-3xl text-(--accent) mb-2">Agent Tool Catalog</h1>
        <p className="text-[length:var(--typo-body)] text-(--foreground-secondary)">
          Every dynamic component the agent can render to SoloView via the chat stream. See the
          file's docstring for the source-of-truth references.
        </p>
      </header>

      <CategoryHeader
        title="Display tools"
        count={12}
        hint="Agent calls `show*`, card renders from input args. Fire-and-forget — agent keeps streaming after the call."
      />

      <CatalogRow
        toolName="showDiceRoll"
        category="display"
        trigger="After roll_dice"
        description="Animated dice roll card with individual die results + total."
      >
        <DiceRollCard
          expression="2d6+3"
          rolls={[5, 4]}
          total={12}
          critical={null}
          status="complete"
        />
      </CatalogRow>

      <CatalogRow
        toolName="showTestOutcome"
        category="display"
        trigger="After roll_test (also auto-rendered from server output — see server-display below)"
        description="Skill/ability test outcome card. Five-tier outcome (critical_success → critical_failure), position/effect framing, suggested GM moves on partial/failure."
      >
        <TestOutcomeCard
          characterName="Captain Ravens"
          skill="Sneak (Body)"
          outcome="partial"
          margin={-2}
          position="risky"
          effect="standard"
          suggestedMoves={["inflict_harm", "tick_clock"]}
          roll={11}
          difficulty={13}
          status="complete"
        />
      </CatalogRow>

      <CatalogRow
        toolName="showAttackResult"
        category="display"
        trigger="After attack (also auto-rendered)"
        description="Attack outcome card with damage, defender HP after, defeat marker."
      >
        <AttackResultCard
          attackerName="Captain Ravens"
          defenderName="Wraith of the Bay"
          hit
          damage={6}
          outcome="success"
          defenderHp={4}
          defenderMaxHp={20}
          defeated={false}
          status="complete"
        />
      </CatalogRow>

      <CatalogRow
        toolName="showCharacterUpdate"
        category="display"
        trigger="After update_character"
        description="Character state-change card (HP / conditions / items)."
      >
        <CharacterUpdateCard
          characterName="Captain Ravens"
          changes={["Took 6 damage from Wraith of the Bay"]}
          hpChange={-6}
          currentHp={18}
          maxHp={24}
          conditionsAdded={["Bleeding"]}
        />
      </CatalogRow>

      <CatalogRow
        toolName="showStressChange"
        category="display"
        trigger="After push_roll / resist_consequence"
        description="Stress meter change card (push for +1d6, resist for severity reduction)."
      >
        <StressChangeCard
          characterName="Captain Ravens"
          previousStress={3}
          newStress={5}
          maxStress={9}
          reason="Pushed: +1d6 to Sneak roll"
        />
      </CatalogRow>

      <CatalogRow
        toolName="showClockTick"
        category="display"
        trigger="After tick_clock"
        description="Clock progression card with before/after segment visualization."
      >
        <ClockTickCard
          clockName="Harbor Watch arrives"
          previousFilled={2}
          newFilled={3}
          totalSegments={4}
          type="countdown"
          reason="Sneak roll partial — guards heard you"
        />
      </CatalogRow>

      <CatalogRow
        toolName="showRestResult"
        category="display"
        trigger="After take_rest"
        description="Rest recovery card (HP + stress recovery for each character)."
      >
        <RestResultCard
          restType="short"
          durationHours={1}
          timeAdvanced={60}
          message="An hour's rest in the warehouse."
          results={[
            {
              characterName: "Captain Ravens",
              hpBefore: 12,
              hpAfter: 18,
              hpRecovered: 6,
              hpMax: 24,
              stressBefore: 5,
              stressAfter: 3,
              stressRecovered: 2,
              conditionsCleared: [],
            },
          ]}
        />
      </CatalogRow>

      <CatalogRow
        toolName="showInventoryChange"
        category="display"
        trigger="After buy_item / sell_item"
        description="Inventory delta card. Direction marker + item name + qty + gold."
      >
        <InventoryChangeCard
          characterName="Captain Ravens"
          itemName="Bell-iron crossbow bolts"
          acquired
          quantity={6}
          goldChange={-24}
          currentGold={76}
        />
      </CatalogRow>

      <CatalogRow
        toolName="showSceneImage"
        category="display"
        trigger="After generate_scene_image"
        description="Generated atmospheric scene image, full-width."
      >
        <ImageCard
          imageUrl={SAMPLE_PORTRAIT}
          imageType="scene"
          entityName="Harbor District at dusk"
          caption="The harbor district at dusk — gulls cry, the lamps come on one by one."
        />
      </CatalogRow>

      <CatalogRow
        toolName="showPortrait"
        category="display"
        trigger="After generate_portrait"
        description="Generated NPC portrait, smaller framing than scene."
      >
        <ImageCard
          imageUrl={SAMPLE_PORTRAIT}
          imageType="portrait"
          entityName="Captain Ravens"
          caption="Captain Ravens, weathered and watchful."
        />
      </CatalogRow>

      <CatalogRow
        toolName="showItemArt"
        category="display"
        trigger="After generate_item_art"
        description="Generated item icon — square, on a plain background."
      >
        <ImageCard
          imageUrl={SAMPLE_PORTRAIT}
          imageType="item"
          entityName="Bell-iron Crossbow Bolts"
          caption="Bell-iron crossbow bolts — bound with verses against the Drowned"
        />
      </CatalogRow>

      <CatalogRow
        toolName="revealPrivateInfo"
        category="display"
        trigger="When agent learns private info to reveal to one PC"
        description="Bordered private-reveal card scoped to a single PC. Used for whispered NPC asides, single-PC discoveries, GM-only info."
      >
        <PrivateRevealCard
          targetPlayerId="player-1"
          targetCharacterName="Captain Ravens"
          info="The Compact's Magister knows you're in the harbor — she's already paid the watch."
          category="whisper"
          sessionId="storybook-session"
        />
      </CatalogRow>

      <CategoryHeader
        title="Server-display tools"
        count={2}
        hint="Server tool's response auto-renders a card. No companion show* call needed."
      />

      <CatalogRow
        toolName="roll_test"
        category="server-display"
        trigger="Server tool — output auto-mapped to TestOutcomeCard"
        description="Skill test resolution. Mapped via renderServerDisplayTool() in GameChatMessages.tsx."
      >
        <TestOutcomeCard
          characterName="Captain Ravens"
          skill="Investigate (Mind)"
          outcome="success"
          margin={3}
          position="controlled"
          effect="great"
          roll={16}
          difficulty={12}
          status="complete"
        />
      </CatalogRow>

      <CatalogRow
        toolName="attack"
        category="server-display"
        trigger="Server tool — output auto-mapped to AttackResultCard"
        description="Attack resolution. Mapped via renderServerDisplayTool()."
      >
        <AttackResultCard
          attackerName="Captain Ravens"
          defenderName="Compact Enforcer"
          hit
          damage={9}
          outcome="critical_success"
          defenderHp={0}
          defenderMaxHp={15}
          defeated
          status="complete"
        />
      </CatalogRow>

      <CategoryHeader
        title="Interactive tools"
        count={6}
        hint="Stream pauses until the client returns a tool result via addToolResult(). Each accepts an optional targetPlayerId — untargeted PCs see a waiting indicator."
      />

      <CatalogRow
        toolName="showDialogue"
        category="interactive"
        trigger="When the agent wants the player to converse with an NPC"
        description="NPC dialogue card with 2-4 response choices. Required choices means the player can't get stuck without a way to reply."
      >
        <DialogueStage
          content={{
            npcId: "captain-ravens-npc",
            npcName: "Captain Ravens",
            portrait: SAMPLE_PORTRAIT,
            text: "You shouldn't be here. The harbor has eyes after dark.",
            responses: [
              "I have business with Magister Thorn.",
              "The Compact sent me. I have a name to clear.",
              "I'm just looking for somewhere to drink.",
            ],
          }}
        />
      </CatalogRow>

      <div className="border-2 border-(--primary)/40 bg-(--surface) p-4 mb-6">
        <div className="flex items-baseline gap-3 mb-2 flex-wrap">
          <code className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
            showShop / requestCombatAction / requestConfirmation / requestSelection /
            requestPartyActions
          </code>
          <span className="font-pixel text-[8px] uppercase tracking-wider px-2 py-0.5 border text-(--primary) border-(--primary)/40">
            interactive
          </span>
        </div>
        <p className="text-[length:var(--typo-body)] text-(--foreground-secondary) mb-3">
          Five additional interactive stages / forms covered by their own dedicated stories under{" "}
          <code>4 Game/Controls</code> and <code>5 Forms</code>:
        </p>
        <ul className="text-[length:var(--typo-body)] text-(--foreground-secondary) list-disc pl-6 space-y-1">
          <li>
            <code>showShop</code> — full shop interface,{" "}
            <em>see ShopStage stories under 4 Game/Stages</em>
          </li>
          <li>
            <code>requestCombatAction</code> — <em>see CombatActionForm under 5 Forms</em>
          </li>
          <li>
            <code>requestConfirmation</code> — <em>see ConfirmationForm under 5 Forms</em>
          </li>
          <li>
            <code>requestSelection</code> — <em>see SelectionForm under 5 Forms</em>
          </li>
          <li>
            <code>requestPartyActions</code> —{" "}
            <em>see PlayerActionForm + ActionRound under 5 Forms / 9 Features/Multiplayer</em>
          </li>
        </ul>
      </div>

      <footer className="mt-12 pt-4 border-t border-(--foreground-muted)/20 text-[length:var(--typo-body)] text-(--foreground-muted)">
        <p>
          <strong>Last reviewed:</strong> May 2026. If the dispatch sets in GameChatMessages.tsx
          have changed, update this catalog and the inventory doc (
          <code>docs/agent-dynamic-components-inventory.md</code>) in lockstep.
        </p>
      </footer>
    </div>
  ),
};
