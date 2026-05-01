# CopilotKit Native Patterns for RPG Game Engine

## Research Summary

**Date:** 2026-02-09
**Purpose:** Understand how to use CopilotKit NATIVELY rather than fighting against its chat-centric architecture. Identify the correct patterns for rendering rich game UI (dialogue, combat, shops, dice rolls) inline in the chat flow, driven by the LangGraph agent.

**Key Finding:** CopilotKit is designed around the concept of "agent-native applications" where the chat IS the primary interface, and rich UI components are rendered INSIDE the chat flow via three mechanisms: (1) frontend actions with `render`/`renderAndWait`, (2) agent state rendering via `useCoAgentStateRender`, and (3) bidirectional shared state via `useCoAgent`. The current MythxEngine architecture fights this by suppressing chat messages and maintaining a separate stage-driven UI. The pivot should lean INTO the chat as the game's primary narrative surface.

---

## Table of Contents

1. [How CopilotKit Is Designed to Be Used](#1-how-copilotkit-is-designed-to-be-used)
2. [The Three Communication Channels](#2-the-three-communication-channels)
3. [Frontend Actions: Rich UI in Chat](#3-frontend-actions-rich-ui-in-chat)
4. [Agent State Rendering: Live Progress in Chat](#4-agent-state-rendering-live-progress-in-chat)
5. [Shared State: Bidirectional Sync](#5-shared-state-bidirectional-sync)
6. [Human-in-the-Loop: Interactive Chat UI](#6-human-in-the-loop-interactive-chat-ui)
7. [Python/LangGraph SDK: Agent-Side Integration](#7-pythonlanggraph-sdk-agent-side-integration)
8. [Current Architecture Analysis](#8-current-architecture-analysis)
9. [Recommended Architecture for RPG Game](#9-recommended-architecture-for-rpg-game)
10. [Implementation Plan](#10-implementation-plan)
11. [Sources](#11-sources)

---

## 1. How CopilotKit Is Designed to Be Used

CopilotKit supports two primary modes:

### Copilot Mode (Sidebar Assistant)

- AI assistant lives in a sidebar/popup
- Application is the primary interface
- Copilot helps with tasks in the existing app

### Agent-Native Mode (Agent Drives the Experience)

- The agent IS the primary orchestrator of the application
- The chat interface IS the main UI surface
- Rich React components render INLINE in the chat
- Application features become tools the agent deploys
- Users collaborate with the agent through the chat

**For our RPG game, Agent-Native mode is the correct fit.** The GM agent drives the narrative, and the chat becomes the game table -- mixing narrative text, dice roll cards, combat displays, dialogue choices, and shop interfaces all inline in the conversation flow.

### The Mental Model Shift

Instead of thinking:

> "The chat is a side channel. The real UI is the stage/viewport."

Think:

> "The chat IS the game. Narrative text, game events, interactive choices, and rich UI all live together in the message stream, just like a tabletop game where narrative and mechanics interleave."

---

## 2. The Three Communication Channels

CopilotKit provides three distinct mechanisms for agent-to-frontend communication:

### Channel 1: Chat Messages (Text)

The agent's natural language responses appear as assistant messages in the chat. This is where narrative text, GM descriptions, and dialogue naturally belong.

### Channel 2: Frontend Actions with Render (Rich UI in Chat)

Frontend actions registered via `useCopilotAction` can render React components inline in the chat when the agent calls them as tools. This is the primary mechanism for game event displays (dice rolls, combat results, shop interfaces).

### Channel 3: Agent State Sync (Sidebar/Persistent UI)

`useCoAgent` provides bidirectional state sync between agent and frontend. `useCoAgentStateRender` can render state changes in the chat. This is best for persistent UI elements like character status, time tracking, and combat state.

### Channel 4: Readable Context (Frontend-to-Agent)

`useCopilotReadable` makes frontend state available to the agent for decision-making.

---

## 3. Frontend Actions: Rich UI in Chat

This is the KEY pattern for our RPG game. When the agent calls a tool, a corresponding React component renders inline in the chat.

### Basic Pattern: `render`

```tsx
// Frontend: Register an action that renders a DiceRollCard in chat
useCopilotAction({
  name: "showDiceRoll",
  description: "Display a dice roll result in the chat",
  parameters: [
    { name: "expression", type: "string", required: true },
    { name: "rolls", type: "number[]", required: true },
    { name: "total", type: "number", required: true },
    { name: "critical", type: "string", required: false },
  ],
  handler: async (args) => {
    // Optional: side effects like sound, state updates
    return `Rolled ${args.expression}: ${args.total}`;
  },
  render: ({ status, args }) => {
    if (status === "executing") {
      return <DiceRollCard expression={args.expression} status="executing" />;
    }
    return (
      <DiceRollCard
        expression={args.expression}
        rolls={args.rolls}
        total={args.total}
        critical={args.critical}
        status="complete"
      />
    );
  },
});
```

The `render` function receives:

- **status**: `"executing"` | `"inProgress"` | `"complete"` | `"error"`
- **args**: The parameters the agent passed to the tool
- **result**: The return value from the handler (when complete)

### Interactive Pattern: `renderAndWaitForResponse`

This is critical for game interactions where the agent needs player input:

```tsx
// Frontend: Dialogue choices that pause the agent until player responds
useCopilotAction({
  name: "showDialogueChoices",
  description: "Present NPC dialogue with player response choices",
  parameters: [
    { name: "npcName", type: "string", required: true },
    { name: "dialogue", type: "string", required: true },
    { name: "choices", type: "object[]", required: true },
  ],
  renderAndWaitForResponse: ({ args, status, respond }) => {
    if (status === "complete") return null;
    return (
      <DialogueBox
        npcName={args.npcName}
        dialogue={args.dialogue}
        choices={args.choices}
        onChoose={(choiceId) => respond?.({ selectedChoice: choiceId })}
      />
    );
  },
});
```

Key behaviors of `renderAndWaitForResponse`:

- Agent execution PAUSES until `respond()` is called
- The `respond()` callback sends data back to the agent as the tool result
- The component renders inline in the chat
- After response, status becomes `"complete"` and the component can hide/update

### How It Works End-to-End

1. Agent decides to show dialogue: calls `showDialogueChoices` tool with args
2. CopilotKit intercepts the tool call on the frontend
3. The `renderAndWaitForResponse` function renders a DialogueBox in the chat
4. Agent execution is paused, waiting for the tool result
5. Player clicks a choice, triggering `respond({ selectedChoice: "choice_1" })`
6. The response flows back to the agent as the tool call result
7. Agent continues processing with the player's choice

### Multiple Actions Compose Naturally

```tsx
// These can all be active simultaneously -- they render as needed
useCopilotAction({ name: "showDiceRoll", render: ... });
useCopilotAction({ name: "showAttackResult", render: ... });
useCopilotAction({ name: "showTestOutcome", render: ... });
useCopilotAction({ name: "showDialogueChoices", renderAndWaitForResponse: ... });
useCopilotAction({ name: "showShopInterface", renderAndWaitForResponse: ... });
useCopilotAction({ name: "showCombatActions", renderAndWaitForResponse: ... });
useCopilotAction({ name: "showCharacterUpdate", render: ... });
```

---

## 4. Agent State Rendering: Live Progress in Chat

`useCoAgentStateRender` renders the agent's internal state as React components in the chat. This is useful for showing what the agent is currently doing.

### Basic Usage

```tsx
useCoAgentStateRender<AgentState>({
  name: "rpgAgent",
  render: ({ state }) => {
    // Show what the agent is currently processing
    if (state?.currentActivity === "resolving_combat") {
      return <CombatProgressIndicator round={state.combatRound} />;
    }
    if (state?.currentActivity === "generating_content") {
      return <GeneratingSpinner label={state.generatingLabel} />;
    }
    return null; // Don't render anything for other states
  },
});
```

### Node-Specific Rendering

You can target specific LangGraph graph nodes:

```tsx
useCoAgentStateRender({
  name: "rpgAgent",
  node: "combat_resolution",
  render: ({ state, nodeName, status }) => {
    return <CombatResolutionProgress state={state} />;
  },
});
```

### When to Use State Render vs. Actions

| Use Case                   | Mechanism                                          | Why                                         |
| -------------------------- | -------------------------------------------------- | ------------------------------------------- |
| Dice roll result           | `useCopilotAction` with `render`                   | Discrete event, triggered by tool call      |
| Combat progress indicator  | `useCoAgentStateRender`                            | Continuous state, updates during processing |
| Dialogue choices           | `useCopilotAction` with `renderAndWaitForResponse` | Needs user input, pauses agent              |
| Character HP change        | `useCopilotAction` with `render`                   | Discrete event triggered by tool            |
| Agent "thinking" indicator | `useCoAgentStateRender`                            | Shows ongoing agent activity                |

---

## 5. Shared State: Bidirectional Sync

`useCoAgent` provides bidirectional state synchronization between the agent and frontend.

### Frontend Reading Agent State

```tsx
const { state, setState, run, stop, isRunning } = useCoAgent<AgentState>({
  name: "rpgAgent",
  initialState: {},
});

// state.gameSnapshot contains current game state
// state.currentActivity tells you what the agent is doing
// state.pendingInterrupt tells you if the agent needs input
```

### Frontend Writing to Agent State

```tsx
// Player updates something the agent needs to know about
setState({
  playerPreferences: {
    combatSpeed: "fast",
    narrativeDetail: "high",
  },
});
```

### Agent Reading Frontend State

On the Python/LangGraph side, the agent receives state updates through the graph state:

```python
def agent_node(state: AgentState):
    # state includes frontend-set values
    preferences = state.get("playerPreferences", {})
    combat_speed = preferences.get("combatSpeed", "normal")
    # ... use in decision making
```

### Making Frontend State Readable

```tsx
// Make current game context available to the agent
useCopilotReadable({
  description: "Current session ID for the game",
  value: sessionId,
});

useCopilotReadable({
  description: "Current world pack ID",
  value: worldId,
});

useCopilotReadable({
  description: "Player's current character details",
  value: JSON.stringify(characterSnapshot),
});
```

---

## 6. Human-in-the-Loop: Interactive Chat UI

CopilotKit supports LangGraph interrupts for human-in-the-loop workflows. This complements the `renderAndWaitForResponse` pattern.

### Using LangGraph Interrupts

On the agent side (Python), you can create interrupts:

```python
from langgraph.types import interrupt

def player_input_node(state):
    # This pauses the graph and sends the interrupt to the frontend
    result = interrupt({
        "type": "COMBAT_ACTION",
        "prompt": "Choose your combat action",
        "options": ["attack", "defend", "flee", "use_item"]
    })
    return {"player_action": result}
```

On the frontend, handle interrupts:

```tsx
import { useLangGraphInterrupt } from "@copilotkit/react";

function CombatActionInterrupt() {
  const { interrupt, value } = useLangGraphInterrupt();

  return (
    <div>
      <p>{value?.prompt}</p>
      {value?.options.map((option) => (
        <button key={option} onClick={() => interrupt(option)}>
          {option}
        </button>
      ))}
    </div>
  );
}
```

### renderAndWaitForResponse vs. LangGraph Interrupts

| Feature           | renderAndWaitForResponse     | LangGraph Interrupts              |
| ----------------- | ---------------------------- | --------------------------------- |
| Trigger           | Agent calls a frontend tool  | Agent hits interrupt() in graph   |
| UI Location       | Inline in chat               | Can be chat or overlay            |
| State Persistence | Tool call state              | Full graph checkpoint             |
| Resumability      | Within conversation          | Survives disconnects              |
| Best For          | Quick choices, confirmations | Critical decisions, complex forms |

**Recommendation:** Use `renderAndWaitForResponse` for most in-game interactions (dialogue choices, shop purchases, simple combat actions). Use LangGraph interrupts for critical decisions that must survive disconnections (character death choices, major plot decisions).

---

## 7. Python/LangGraph SDK: Agent-Side Integration

### Setting Up the Agent

```python
from copilotkit.langgraph_agent import LangGraphAgent
from copilotkit import CopilotKitRemoteEndpoint
from copilotkit.fastapi import add_fastapi_endpoint
from copilotkit.langgraph import (
    copilotkit_customize_config,
    copilotkit_emit_state,
    copilotkit_emit_message,
)
from langgraph.graph import StateGraph
from typing import TypedDict

class RPGAgentState(TypedDict):
    messages: list
    sessionId: str
    worldPackId: str
    currentActivity: str
    gameSnapshot: dict
    # ... other state fields

# Build graph
workflow = StateGraph(RPGAgentState)
workflow.add_node("gm_narrate", gm_narrate_node)
workflow.add_node("resolve_action", resolve_action_node)
workflow.add_node("player_input", player_input_node)
# ... add edges, conditionals
compiled = workflow.compile()

# Wrap with CopilotKit
agent = LangGraphAgent(graph=compiled)
endpoint = CopilotKitRemoteEndpoint(agents=[agent])

# Expose via FastAPI
app = FastAPI()
add_fastapi_endpoint(app, endpoint, "/copilotkit")
```

### Controlling What Gets Emitted

```python
async def gm_narrate_node(state, config):
    # Emit the narrative as a chat message (default behavior)
    # But suppress tool call events from cluttering the chat
    config = copilotkit_customize_config(
        config,
        emit_messages=True,      # Let narrative text flow to chat
        emit_tool_calls=False,   # Don't show raw tool calls
    )
    # ... generate narrative
```

```python
async def resolve_action_node(state, config):
    # DON'T emit messages (the frontend action render handles display)
    # But DO emit tool calls (so frontend can render DiceRollCard etc.)
    config = copilotkit_customize_config(
        config,
        emit_messages=False,
        emit_tool_calls=True,  # or ["showDiceRoll", "showAttackResult"]
    )
    # ... resolve action, call tools
```

### Emitting State Updates

```python
async def combat_resolution_node(state, config):
    # Emit state so useCoAgentStateRender can show progress
    await copilotkit_emit_state(config, {
        "currentActivity": "resolving_combat",
        "combatRound": state["combat_round"],
        "combatProgress": "rolling_initiative",
    })

    # ... resolve combat

    await copilotkit_emit_state(config, {
        "combatProgress": "applying_damage",
    })
```

### Key Configuration Options

| Option                    | Type                | Default | Purpose                                    |
| ------------------------- | ------------------- | ------- | ------------------------------------------ |
| `emit_messages`           | `bool`              | `True`  | Whether LLM text responses appear in chat  |
| `emit_tool_calls`         | `bool \| list[str]` | `True`  | Whether tool calls are sent to frontend    |
| `emit_intermediate_state` | `list[dict]`        | `[]`    | Which state fields to stream mid-execution |

---

## 8. Current Architecture Analysis

### What We're Doing Wrong (Fighting CopilotKit)

1. **Message Output Filter** (`message-output-filter.ts`)
   - Suppresses assistant narrative messages after `set_stage` tool calls
   - This fights the chat-centric design. We should WANT narrative in the chat.

2. **Stage-Driven UI Separate from Chat**
   - We have `set_stage` tool that switches a viewport to show different content
   - The chat is relegated to a side channel
   - CopilotKit wants the chat to BE the primary surface

3. **Interrupt Overlay System** (`InterruptContext.tsx`, `InterruptOverlay.tsx`)
   - Custom interrupt system using WebSocket events
   - Renders interrupts as modal overlays OUTSIDE the chat
   - CopilotKit natively supports this via `renderAndWaitForResponse` INSIDE the chat

4. **Game Event Cards Not Wired to Actions**
   - `DiceRollCard`, `TestOutcomeCard`, `AttackResultCard` exist but are referenced as "Rendered by CopilotKit action" without actual `useCopilotAction` registrations
   - These should be rendered via `useCopilotAction` `render` functions

5. **Context Injection Hack** (`use-rpg-agent.ts`)
   - Manually injects `[SYSTEM:CONTEXT]` messages into the conversation
   - Should use `useCopilotReadable` (which is already partially used) and agent state

### What We're Doing Right

1. **`useCopilotReadable`** for session/world context -- good pattern, keep it
2. **`useCoAgent`** for agent state -- good, but underutilized
3. **`useCopilotAction`** for AI suggestions -- correct pattern, extend it
4. **LangGraph agent with tools** -- correct backend architecture
5. **Game event card components** -- well-built, just need proper wiring

---

## 9. Recommended Architecture for RPG Game

### Core Principle: The Chat IS the Game Table

The chat window becomes the tabletop. Messages interleave:

- **GM narrative text** (assistant messages) -- descriptions, NPC speech, scene-setting
- **Dice roll cards** (rendered via `useCopilotAction`) -- inline styled components
- **Combat result cards** (rendered via `useCopilotAction`) -- damage, HP, outcomes
- **Dialogue choice panels** (rendered via `renderAndWaitForResponse`) -- player picks response
- **Shop interfaces** (rendered via `renderAndWaitForResponse`) -- browse and buy items
- **Player messages** (user messages) -- player actions, questions, roleplay
- **Status updates** (rendered via `useCoAgentStateRender`) -- combat round indicators

### Architecture Diagram

```
+------------------------------------------------------------------+
|  Game Session Layout                                             |
|                                                                  |
|  +------------------+  +----------------------------+  +--------+|
|  | Left Sidebar     |  | Chat (CopilotChat)         |  | Right  ||
|  |                  |  |                            |  | Sidebar||
|  | - Character      |  | [GM] You enter the tavern. |  |        ||
|  |   Detail Panel   |  | The barkeep eyes you...    |  | Outcome||
|  |   (useCoAgent    |  |                            |  | Panel  ||
|  |    state-driven) |  | [DiceRollCard: Perception] |  |        ||
|  |                  |  | d20+3 = 17  SUCCESS        |  | Time   ||
|  | - Party Panel    |  |                            |  | Tracker||
|  |                  |  | [GM] You notice a hooded   |  |        ||
|  | - Combat Status  |  | figure in the corner...    |  | Clocks ||
|  |   (useCoAgent    |  |                            |  |        ||
|  |    state-driven) |  | [DialogueBox: Barkeep]     |  |        ||
|  |                  |  | "What'll it be?"           |  |        ||
|  | - Clocks         |  | > [Ask about stranger]     |  |        ||
|  |                  |  | > [Order a drink]          |  |        ||
|  |                  |  | > [Leave quietly]          |  |        ||
|  |                  |  |                            |  |        ||
|  |                  |  | [You] Ask about stranger   |  |        ||
|  |                  |  |                            |  |        ||
|  |                  |  | [AttackResultCard]         |  |        ||
|  |                  |  | Rogue attacks Bandit       |  |        ||
|  |                  |  | HIT! 8 damage              |  |        ||
|  +------------------+  +----------------------------+  +--------+|
+------------------------------------------------------------------+
```

### Remove/Replace These

| Current                        | Replace With                                  |
| ------------------------------ | --------------------------------------------- |
| `message-output-filter.ts`     | DELETE. Let narrative flow naturally.         |
| `set_stage` tool               | DELETE. No more stage switching.              |
| `InterruptOverlay` (modal)     | `renderAndWaitForResponse` inline in chat     |
| `InterruptContext` (WebSocket) | CopilotKit native interrupt handling          |
| Context injection hack         | `useCopilotReadable` (already partially done) |

### Keep and Enhance These

| Current                | Enhancement                                   |
| ---------------------- | --------------------------------------------- |
| `DiceRollCard`         | Wire to `useCopilotAction` with `render`      |
| `TestOutcomeCard`      | Wire to `useCopilotAction` with `render`      |
| `AttackResultCard`     | Wire to `useCopilotAction` with `render`      |
| `CharacterUpdateCard`  | Wire to `useCopilotAction` with `render`      |
| `StressChangeCard`     | Wire to `useCopilotAction` with `render`      |
| `ClockTickCard`        | Wire to `useCopilotAction` with `render`      |
| `CharacterDetailPanel` | Keep in sidebar, drive via `useCoAgent` state |
| `CombatStatus`         | Keep in sidebar, drive via `useCoAgent` state |
| AI Suggestions         | Already uses `useCopilotAction` -- good       |

### New Components Needed

| Component            | Mechanism                  | Purpose                     |
| -------------------- | -------------------------- | --------------------------- |
| `DialogueChoices`    | `renderAndWaitForResponse` | NPC dialogue with choices   |
| `ShopInterface`      | `renderAndWaitForResponse` | Buy/sell items              |
| `RestMenu`           | `renderAndWaitForResponse` | Short/long rest options     |
| `CombatActionPicker` | `renderAndWaitForResponse` | Choose combat action        |
| `SkillCheckPrompt`   | `renderAndWaitForResponse` | Confirm/modify skill check  |
| `LootDisplay`        | `render`                   | Show discovered items       |
| `MapReveal`          | `render`                   | Show location on map        |
| `QuestUpdate`        | `render`                   | Quest progress notification |

---

## 10. Implementation Plan

### Phase 1: Wire Existing Cards to CopilotKit Actions

Create a single hook that registers all game event display actions:

```tsx
// hooks/use-game-event-actions.ts
"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { TestOutcomeCard } from "@/components/game-events/TestOutcomeCard";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";
import { CharacterUpdateCard } from "@/components/game-events/CharacterUpdateCard";
import { StressChangeCard } from "@/components/game-events/StressChangeCard";
import { ClockTickCard } from "@/components/game-events/ClockTickCard";

export function useGameEventActions() {
  // Dice Roll Display
  useCopilotAction({
    name: "showDiceRoll",
    description: "Display a dice roll result with animation",
    parameters: [
      { name: "expression", type: "string", required: true },
      { name: "rolls", type: "number[]", required: true },
      { name: "total", type: "number", required: true },
      { name: "critical", type: "string", required: false },
    ],
    handler: async ({ expression, total }) => {
      return `Rolled ${expression}: ${total}`;
    },
    render: ({ status, args }) => (
      <DiceRollCard
        expression={args.expression}
        rolls={args.rolls ?? []}
        total={args.total ?? 0}
        critical={args.critical}
        status={status === "executing" ? "executing" : "complete"}
      />
    ),
  });

  // Test Outcome Display
  useCopilotAction({
    name: "showTestOutcome",
    description: "Display a skill/ability test result with position/effect",
    parameters: [
      { name: "characterName", type: "string", required: true },
      { name: "skill", type: "string", required: true },
      { name: "outcome", type: "string", required: true },
      { name: "margin", type: "number", required: true },
      { name: "position", type: "string", required: false },
      { name: "effect", type: "string", required: false },
      { name: "suggestedMoves", type: "string[]", required: false },
      { name: "roll", type: "number", required: false },
      { name: "expression", type: "string", required: false },
      { name: "difficulty", type: "number", required: false },
    ],
    handler: async ({ characterName, skill, outcome }) => {
      return `${characterName} tests ${skill}: ${outcome}`;
    },
    render: ({ status, args }) => (
      <TestOutcomeCard
        characterName={args.characterName}
        skill={args.skill}
        outcome={args.outcome}
        margin={args.margin ?? 0}
        position={args.position}
        effect={args.effect}
        suggestedMoves={args.suggestedMoves}
        roll={args.roll}
        expression={args.expression}
        difficulty={args.difficulty}
        status={status === "executing" ? "executing" : "complete"}
      />
    ),
  });

  // Attack Result Display
  useCopilotAction({
    name: "showAttackResult",
    description: "Display an attack result with damage and HP",
    parameters: [
      { name: "attackerName", type: "string", required: true },
      { name: "defenderName", type: "string", required: true },
      { name: "hit", type: "boolean", required: true },
      { name: "damage", type: "number", required: true },
      { name: "outcome", type: "string", required: true },
      { name: "defenderHp", type: "number", required: true },
      { name: "defenderMaxHp", type: "number", required: true },
      { name: "conditionsApplied", type: "string[]", required: false },
      { name: "defeated", type: "boolean", required: false },
    ],
    handler: async ({ attackerName, defenderName, hit, damage }) => {
      return hit
        ? `${attackerName} hits ${defenderName} for ${damage} damage!`
        : `${attackerName} misses ${defenderName}!`;
    },
    render: ({ status, args }) => (
      <AttackResultCard
        attackerName={args.attackerName}
        defenderName={args.defenderName}
        hit={args.hit ?? false}
        damage={args.damage ?? 0}
        outcome={args.outcome}
        defenderHp={args.defenderHp ?? 0}
        defenderMaxHp={args.defenderMaxHp ?? 0}
        conditionsApplied={args.conditionsApplied}
        defeated={args.defeated}
        status={status === "executing" ? "executing" : "complete"}
      />
    ),
  });

  // ... similar for CharacterUpdateCard, StressChangeCard, ClockTickCard
}
```

### Phase 2: Add Interactive Game Actions

```tsx
// hooks/use-game-interaction-actions.ts
"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { DialogueBox } from "@/components/fantasy/DialogueBox";

export function useGameInteractionActions() {
  // Dialogue with Choices
  useCopilotAction({
    name: "showDialogue",
    description: "Present NPC dialogue with response choices. Agent pauses until player chooses.",
    parameters: [
      { name: "npcName", type: "string", required: true },
      { name: "npcPortrait", type: "string", required: false },
      { name: "dialogue", type: "string", required: true },
      { name: "emotion", type: "string", required: false },
      {
        name: "choices",
        type: "object[]",
        required: true,
        attributes: [
          { name: "id", type: "string", required: true },
          { name: "text", type: "string", required: true },
          { name: "tone", type: "string", required: false },
          { name: "skillCheck", type: "string", required: false },
        ],
      },
    ],
    renderAndWaitForResponse: ({ args, status, respond }) => {
      if (status === "complete") return null;
      return (
        <DialogueBox
          npcName={args.npcName}
          portrait={args.npcPortrait}
          text={args.dialogue}
          emotion={args.emotion}
          choices={args.choices?.map((c) => ({
            id: c.id,
            text: c.text,
            tone: c.tone,
            skillCheck: c.skillCheck,
          }))}
          onChoose={(choiceId) => {
            const choice = args.choices?.find((c) => c.id === choiceId);
            respond?.({
              choiceId,
              choiceText: choice?.text ?? "",
            });
          }}
        />
      );
    },
  });

  // Shop Interface
  useCopilotAction({
    name: "showShop",
    description:
      "Open a shop interface for buying/selling items. Agent pauses until player finishes shopping.",
    parameters: [
      { name: "shopName", type: "string", required: true },
      { name: "shopkeeperName", type: "string", required: true },
      {
        name: "inventory",
        type: "object[]",
        required: true,
        attributes: [
          { name: "id", type: "string", required: true },
          { name: "name", type: "string", required: true },
          { name: "description", type: "string", required: true },
          { name: "price", type: "number", required: true },
          { name: "category", type: "string", required: false },
        ],
      },
      { name: "playerGold", type: "number", required: true },
    ],
    renderAndWaitForResponse: ({ args, status, respond }) => {
      if (status === "complete") return null;
      return (
        <ShopInterface
          shopName={args.shopName}
          shopkeeper={args.shopkeeperName}
          inventory={args.inventory ?? []}
          playerGold={args.playerGold ?? 0}
          onPurchase={(itemIds) => respond?.({ purchased: itemIds })}
          onLeave={() => respond?.({ purchased: [] })}
        />
      );
    },
  });

  // Combat Action Selection
  useCopilotAction({
    name: "requestCombatAction",
    description: "Ask player to choose their combat action. Agent pauses until player decides.",
    parameters: [
      { name: "characterName", type: "string", required: true },
      { name: "availableActions", type: "string[]", required: true },
      { name: "targets", type: "string[]", required: false },
      { name: "roundNumber", type: "number", required: false },
      { name: "situationSummary", type: "string", required: false },
    ],
    renderAndWaitForResponse: ({ args, status, respond }) => {
      if (status === "complete") return null;
      return (
        <CombatActionPicker
          characterName={args.characterName}
          actions={args.availableActions ?? []}
          targets={args.targets}
          round={args.roundNumber}
          situation={args.situationSummary}
          onAction={(action, target) => respond?.({ action, target })}
        />
      );
    },
  });
}
```

### Phase 3: Agent State for Persistent UI

```tsx
// hooks/use-game-state-render.ts
"use client";

import { useCoAgentStateRender } from "@copilotkit/react-core";
import type { AgentState } from "@mythxengine/types";

export function useGameStateRender() {
  useCoAgentStateRender<AgentState>({
    name: "rpgAgent",
    render: ({ state }) => {
      if (!state) return null;

      // Show combat round indicator
      if (state.currentActivity === "resolving_combat") {
        return (
          <div className="my-2 p-3 bg-red-900/20 border border-red-500/30 rounded-none">
            <span className="text-xs font-pixel text-red-400 uppercase">
              Combat Round {state.gameSnapshot?.combat?.round ?? "?"}
            </span>
          </div>
        );
      }

      // Show "agent is thinking" for long operations
      if (state.currentActivity === "generating_content") {
        return (
          <div className="my-2 p-3 bg-purple-900/20 border border-purple-500/30 rounded-none animate-pulse">
            <span className="text-xs font-pixel text-purple-400">The GM contemplates...</span>
          </div>
        );
      }

      return null;
    },
  });
}
```

### Phase 4: Update Agent to Call Frontend Actions

On the LangGraph agent side, the agent's tools should include frontend actions:

```python
# The agent calls showDiceRoll as a tool after rolling dice
# CopilotKit automatically routes this to the frontend action

async def gm_node(state, config):
    config = copilotkit_customize_config(
        config,
        emit_messages=True,     # Narrative text goes to chat
        emit_tool_calls=True,   # Tool calls trigger frontend renders
    )

    # The LLM naturally calls showDiceRoll, showDialogue, etc.
    # as tools when appropriate in its response

    # Emit state for sidebar updates
    await copilotkit_emit_state(config, {
        "currentActivity": "narrating",
        "gameSnapshot": build_snapshot(state),
    })
```

### Phase 5: Simplify the Provider Stack

```tsx
// providers.tsx - simplified
export function GameSessionProvider({
  children,
  sessionId,
  initialSnapshot,
}: {
  children: ReactNode;
  sessionId: string;
  initialSnapshot?: GameSnapshot;
}) {
  return (
    <CopilotKit runtimeUrl="/api/copilotkit" agent="rpgAgent" threadId={sessionId}>
      <GameStateProvider sessionId={sessionId} initialSnapshot={initialSnapshot}>
        <GameEventActions /> {/* Registers all useCopilotAction hooks */}
        <GameStateRenderer /> {/* Registers useCoAgentStateRender */}
        {children}
      </GameStateProvider>
    </CopilotKit>
  );
}

// Wrapper components that register hooks
function GameEventActions() {
  useGameEventActions();
  useGameInteractionActions();
  return null;
}

function GameStateRenderer() {
  useGameStateRender();
  return null;
}
```

### Phase 6: Chat-First Layout

```tsx
// The main game view becomes chat-centric
export function GameView({ sessionId, worldId }) {
  return (
    <div className="flex h-full">
      {/* Left sidebar: character/party/combat status */}
      <aside className="w-64">
        <CharacterSidebar /> {/* Driven by useCoAgent state */}
      </aside>

      {/* Center: THE CHAT IS THE GAME */}
      <main className="flex-1">
        <CopilotChat
          instructions={RPG_GM_INSTRUCTIONS}
          labels={{
            title: "Adventure",
            initial: "Your adventure begins...",
          }}
          className="h-full"
        />
      </main>

      {/* Right sidebar: outcomes/clocks/map */}
      <aside className="w-80">
        <GameInfoSidebar />
      </aside>
    </div>
  );
}
```

---

## 11. Sources

- [CopilotKit Documentation - CoAgents](https://docs.copilotkit.ai/coagents)
- [CopilotKit - useCopilotAction Reference](https://docs.copilotkit.ai/reference/hooks/useCopilotAction)
- [CopilotKit - useCoAgentStateRender Reference](https://docs.copilotkit.ai/reference/hooks/useCoAgentStateRender)
- [CopilotKit - CoAgent State Concept](https://docs.copilotkit.ai/concepts/coagent-state)
- [CopilotKit - Copilot Actions Concept](https://docs.copilotkit.ai/concepts/copilot-actions)
- [CopilotKit - Generative UI Guide](https://docs.copilotkit.ai/direct-to-llm/guides/generative-ui)
- [CopilotKit - Tool-Based Generative UI](https://docs.copilotkit.ai/langgraph/generative-ui/tool-based)
- [CopilotKit - Human-in-the-Loop](https://docs.copilotkit.ai/coagents/human-in-the-loop)
- [CopilotKit - LangGraph SDK Reference](https://docs.copilotkit.ai/reference/sdk/python/LangGraph)
- [CopilotKit Python SDK DeepWiki](<https://deepwiki.com/CopilotKit/CopilotKit/6-python-sdk-(copilotkit)>)
- [CopilotKit GitHub - renderAndWaitForResponse Issue #1455](https://github.com/CopilotKit/CopilotKit/issues/1455)
- [Blog: Build UI for LangGraph Agent with CopilotKit](https://www.copilotkit.ai/blog/easily-build-a-ui-for-your-ai-agent-in-minutes-langgraph-copilotkit)
- [Blog: Build Agent-Native Applications](https://www.copilotkit.ai/blog/everything-you-need-to-build-agent-native-applications)
- [CopilotKit GitHub Repository](https://github.com/CopilotKit/CopilotKit)
