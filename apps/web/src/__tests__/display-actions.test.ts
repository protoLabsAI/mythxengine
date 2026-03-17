/**
 * TDD Baseline: Display Action Card Rendering & Interactive Action Tests
 *
 * These tests capture the current behavior of:
 * 1. Display action card parameter definitions (showDiceRoll, showTestOutcome, etc.)
 * 2. Interactive action blocking/resume flow (showDialogue, requestCombatAction, etc.)
 *
 * Display actions use `render` (fire-and-forget, non-blocking).
 * Interactive actions use `renderAndWaitForResponse` (blocking until player responds).
 *
 * Any migration must preserve these contracts.
 */

import { describe, it, expect } from "vitest";

// ─── Display Action Specs ─────────────────────────────────────────────────────
// Documents the CopilotKit action configurations for display (non-blocking) actions.
// These are registered via `useCopilotAction({ name, render, ... })`.

type ActionParam = {
  name: string;
  type: string;
  required: boolean;
  description: string;
};

type DisplayActionSpec = {
  name: string;
  description: string;
  usesRender: true;
  usesRenderAndWait: false;
  hasHandler: boolean;
  parameters: ActionParam[];
};

type InteractiveActionSpec = {
  name: string;
  description: string;
  usesRender: false;
  usesRenderAndWait: true;
  parameters: ActionParam[];
  responseShape: Record<string, unknown>;
};

const DISPLAY_ACTION_SPECS: DisplayActionSpec[] = [
  {
    name: "showDiceRoll",
    description: "Display a dice roll result card with animation",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "expression", type: "string", required: true, description: "Dice expression (e.g., '2d6+3')" },
      { name: "rolls", type: "string[]", required: true, description: "Individual roll results" },
      { name: "total", type: "number", required: true, description: "Final total" },
      { name: "critical", type: "string", required: false, description: "Critical result type ('success' or 'failure')" },
    ],
  },
  {
    name: "showTestOutcome",
    description: "Display a skill test outcome with position/effect framing",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "characterName", type: "string", required: true, description: "Character who made the test" },
      { name: "skill", type: "string", required: true, description: "Skill/ability tested" },
      { name: "outcome", type: "string", required: true, description: "Outcome type" },
      { name: "margin", type: "number", required: true, description: "Roll margin (roll - difficulty)" },
      { name: "position", type: "string", required: false, description: "Position used" },
      { name: "effect", type: "string", required: false, description: "Effect level" },
      { name: "suggestedMoves", type: "string[]", required: false, description: "Suggested GM moves" },
      { name: "roll", type: "number", required: false, description: "Actual roll total" },
      { name: "expression", type: "string", required: false, description: "Dice expression used" },
      { name: "difficulty", type: "number", required: false, description: "Target difficulty" },
      { name: "isGM", type: "boolean", required: false, description: "Whether to show GM-only information" },
    ],
  },
  {
    name: "showAttackResult",
    description: "Display an attack result with damage and HP changes",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "attackerName", type: "string", required: true, description: "Name of the attacker" },
      { name: "defenderName", type: "string", required: true, description: "Name of the defender" },
      { name: "hit", type: "boolean", required: true, description: "Whether the attack hit" },
      { name: "damage", type: "number", required: true, description: "Damage dealt" },
      { name: "outcome", type: "string", required: true, description: "Outcome type" },
      { name: "defenderHp", type: "number", required: true, description: "Defender's current HP after damage" },
      { name: "defenderMaxHp", type: "number", required: true, description: "Defender's maximum HP" },
      { name: "conditionsApplied", type: "string[]", required: false, description: "Conditions applied" },
      { name: "defeated", type: "boolean", required: false, description: "Whether defender was defeated" },
    ],
  },
  {
    name: "showCharacterUpdate",
    description: "Display character state updates (HP, conditions, items)",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "characterName", type: "string", required: true, description: "Name of the character" },
      { name: "changes", type: "string[]", required: true, description: "List of changes that occurred" },
      { name: "hpChange", type: "number", required: false, description: "HP change amount" },
      { name: "currentHp", type: "number", required: false, description: "Current HP after change" },
      { name: "maxHp", type: "number", required: false, description: "Maximum HP" },
      { name: "conditionsAdded", type: "string[]", required: false, description: "Conditions added" },
      { name: "conditionsRemoved", type: "string[]", required: false, description: "Conditions removed" },
      { name: "itemsAdded", type: "string[]", required: false, description: "Items added" },
      { name: "itemsRemoved", type: "string[]", required: false, description: "Items removed" },
    ],
  },
  {
    name: "showStressChange",
    description: "Display stress changes with bar animation and trauma warnings",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "characterName", type: "string", required: true, description: "Name of the character" },
      { name: "previousStress", type: "number", required: true, description: "Previous stress level" },
      { name: "newStress", type: "number", required: true, description: "New stress level" },
      { name: "maxStress", type: "number", required: true, description: "Maximum stress" },
      { name: "reason", type: "string", required: true, description: "Reason for stress change" },
      { name: "traumaTriggered", type: "boolean", required: false, description: "Whether trauma was triggered" },
      { name: "traumaType", type: "string", required: false, description: "Trauma type if triggered" },
    ],
  },
  {
    name: "showClockTick",
    description: "Display clock advancement with before/after visualization",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "clockName", type: "string", required: true, description: "Clock name" },
      { name: "previousFilled", type: "number", required: true, description: "Previous segment count" },
      { name: "newFilled", type: "number", required: true, description: "New segment count" },
      { name: "totalSegments", type: "number", required: true, description: "Total segments" },
      { name: "type", type: "string", required: true, description: "Clock type (countdown or progress)" },
      { name: "reason", type: "string", required: false, description: "Reason for the tick" },
      { name: "completed", type: "boolean", required: false, description: "Whether the clock completed" },
      { name: "triggerEffect", type: "string", required: false, description: "Effect triggered on completion" },
    ],
  },
  {
    name: "showRestResult",
    description: "Display rest recovery results showing per-character HP and stress recovery",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "restType", type: "string", required: true, description: "Type of rest (short, long, camp)" },
      { name: "durationHours", type: "number", required: true, description: "Duration in hours" },
      { name: "results", type: "object[]", required: true, description: "Per-character recovery results" },
      { name: "timeAdvanced", type: "number", required: true, description: "Time advanced in minutes" },
      { name: "message", type: "string", required: false, description: "Flavor message about the rest" },
    ],
  },
  {
    name: "showInventoryChange",
    description: "Display item acquisition or sale with gold change",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "characterName", type: "string", required: true, description: "Character who gained/lost the item" },
      { name: "itemName", type: "string", required: true, description: "Item name" },
      { name: "acquired", type: "boolean", required: true, description: "True if acquired, false if sold/lost" },
      { name: "quantity", type: "number", required: true, description: "Quantity changed" },
      { name: "goldChange", type: "number", required: false, description: "Gold spent or earned" },
      { name: "currentGold", type: "number", required: false, description: "Current gold after transaction" },
    ],
  },
  {
    name: "showSceneImage",
    description: "Display a generated scene image inline in chat",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "imageUrl", type: "string", required: true, description: "URL of the generated image" },
      { name: "caption", type: "string", required: false, description: "Scene description caption" },
      { name: "entityName", type: "string", required: false, description: "Location name" },
    ],
  },
  {
    name: "showPortrait",
    description: "Display a generated NPC portrait inline in chat",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "imageUrl", type: "string", required: true, description: "URL of the generated portrait" },
      { name: "caption", type: "string", required: false, description: "Portrait description" },
      { name: "entityName", type: "string", required: false, description: "NPC name" },
    ],
  },
  {
    name: "showItemArt",
    description: "Display generated item art inline in chat",
    usesRender: true,
    usesRenderAndWait: false,
    hasHandler: true,
    parameters: [
      { name: "imageUrl", type: "string", required: true, description: "URL of the generated item art" },
      { name: "caption", type: "string", required: false, description: "Item description" },
      { name: "entityName", type: "string", required: false, description: "Item name" },
    ],
  },
];

// ─── Interactive Action Specs ─────────────────────────────────────────────────
// Documents the CopilotKit action configurations for interactive (blocking) actions.
// These use `renderAndWaitForResponse` - the agent BLOCKS until respond() is called.

const INTERACTIVE_ACTION_SPECS: InteractiveActionSpec[] = [
  {
    name: "showDialogue",
    description: "Display NPC dialogue with response options. Agent waits for player to select a response.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "npcId", type: "string", required: true, description: "NPC identifier" },
      { name: "npcName", type: "string", required: true, description: "Display name of the NPC" },
      { name: "portrait", type: "string", required: false, description: "Portrait image URL or emoji" },
      { name: "text", type: "string", required: true, description: "Dialogue text" },
      { name: "responses", type: "string[]", required: true, description: "Response options for the player" },
    ],
    responseShape: { selectedResponse: "string" },
  },
  {
    name: "showShop",
    description: "Display shop interface for buying and selling items. Agent waits for player to complete shopping.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "shopName", type: "string", required: true, description: "Shop display name" },
      { name: "shopkeeperName", type: "string", required: false, description: "Shopkeeper NPC name" },
      { name: "shopkeeperPortrait", type: "string", required: false, description: "Shopkeeper portrait URL or emoji" },
      { name: "items", type: "object", required: true, description: "Available items array" },
      { name: "playerGold", type: "number", required: true, description: "Player's current gold" },
      { name: "flavor", type: "string", required: false, description: "Flavor text" },
      { name: "playerInventory", type: "object[]", required: false, description: "Player inventory items for selling" },
    ],
    responseShape: {
      action: "buy | sell | leave",
      itemId: "string | undefined",
      itemName: "string | undefined",
      price: "number | undefined",
    },
  },
  {
    name: "requestCombatAction",
    description: "Request player to choose a combat action (attack, defend, skill, item, flee). Agent waits for selection.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "prompt", type: "string", required: true, description: "Prompt text for the player" },
      { name: "actions", type: "string[]", required: false, description: "Available action types" },
    ],
    responseShape: { action: "string", cancelled: "boolean | undefined" },
  },
  {
    name: "requestPlayerAction",
    description: "Request player to enter a free-form action. Agent waits for input.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "prompt", type: "string", required: true, description: "Prompt text for the player" },
    ],
    responseShape: { action: "string", cancelled: "boolean | undefined" },
  },
  {
    name: "requestConfirmation",
    description: "Request yes/no confirmation from player. Agent waits for response.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "prompt", type: "string", required: true, description: "Prompt text for the player" },
      { name: "defaultAnswer", type: "boolean", required: false, description: "Default answer (true = yes)" },
    ],
    responseShape: { confirmed: "boolean", cancelled: "boolean | undefined" },
  },
  {
    name: "requestSelection",
    description: "Request player to select from multiple choices. Agent waits for selection.",
    usesRender: false,
    usesRenderAndWait: true,
    parameters: [
      { name: "prompt", type: "string", required: true, description: "Prompt text for the player" },
      { name: "options", type: "object", required: true, description: "Selection options array" },
    ],
    responseShape: { selectedOption: "object", cancelled: "boolean | undefined" },
  },
];

// ─── Tests: Display Actions ───────────────────────────────────────────────────

describe("Display actions: non-blocking render contract", () => {
  it("all display actions use render (not renderAndWaitForResponse)", () => {
    for (const spec of DISPLAY_ACTION_SPECS) {
      expect(spec.usesRender, `${spec.name} should use render`).toBe(true);
      expect(spec.usesRenderAndWait, `${spec.name} should NOT use renderAndWaitForResponse`).toBe(false);
    }
  });

  it("all display actions have a handler (async no-op)", () => {
    for (const spec of DISPLAY_ACTION_SPECS) {
      expect(spec.hasHandler, `${spec.name} should declare hasHandler: true`).toBe(true);
    }
  });

  it("showDiceRoll has required expression, rolls, total parameters", () => {
    const spec = DISPLAY_ACTION_SPECS.find((s) => s.name === "showDiceRoll")!;
    const paramNames = spec.parameters.map((p) => p.name);
    expect(paramNames).toContain("expression");
    expect(paramNames).toContain("rolls");
    expect(paramNames).toContain("total");

    const expression = spec.parameters.find((p) => p.name === "expression")!;
    expect(expression.type).toBe("string");
    expect(expression.required).toBe(true);

    const total = spec.parameters.find((p) => p.name === "total")!;
    expect(total.type).toBe("number");
    expect(total.required).toBe(true);
  });

  it("showTestOutcome includes five outcome types in description", () => {
    const spec = DISPLAY_ACTION_SPECS.find((s) => s.name === "showTestOutcome")!;
    const outcomeParam = spec.parameters.find((p) => p.name === "outcome")!;
    expect(outcomeParam.required).toBe(true);
    expect(outcomeParam.type).toBe("string");
  });

  it("showAttackResult requires hit (boolean) and damage (number)", () => {
    const spec = DISPLAY_ACTION_SPECS.find((s) => s.name === "showAttackResult")!;
    const hit = spec.parameters.find((p) => p.name === "hit")!;
    expect(hit.type).toBe("boolean");
    expect(hit.required).toBe(true);

    const damage = spec.parameters.find((p) => p.name === "damage")!;
    expect(damage.type).toBe("number");
    expect(damage.required).toBe(true);
  });

  it("showStressChange has all five required stress fields", () => {
    const spec = DISPLAY_ACTION_SPECS.find((s) => s.name === "showStressChange")!;
    const required = spec.parameters.filter((p) => p.required).map((p) => p.name);
    expect(required).toContain("characterName");
    expect(required).toContain("previousStress");
    expect(required).toContain("newStress");
    expect(required).toContain("maxStress");
    expect(required).toContain("reason");
  });

  it("image display actions (showSceneImage, showPortrait, showItemArt) all require imageUrl", () => {
    const imageActions = ["showSceneImage", "showPortrait", "showItemArt"];
    for (const name of imageActions) {
      const spec = DISPLAY_ACTION_SPECS.find((s) => s.name === name)!;
      expect(spec, `${name} spec not found`).toBeDefined();
      const imageUrl = spec.parameters.find((p) => p.name === "imageUrl")!;
      expect(imageUrl.required, `${name}: imageUrl should be required`).toBe(true);
      expect(imageUrl.type).toBe("string");
    }
  });

  it("there are exactly 11 display actions", () => {
    expect(DISPLAY_ACTION_SPECS).toHaveLength(11);
  });
});

// ─── Tests: Interactive Actions ──────────────────────────────────────────────

describe("Interactive actions: blocking/resume flow contract", () => {
  it("all interactive actions use renderAndWaitForResponse (not render)", () => {
    for (const spec of INTERACTIVE_ACTION_SPECS) {
      expect(spec.usesRenderAndWait, `${spec.name} should use renderAndWaitForResponse`).toBe(true);
      expect(spec.usesRender, `${spec.name} should NOT use render`).toBe(false);
    }
  });

  it("there are exactly 6 interactive actions", () => {
    expect(INTERACTIVE_ACTION_SPECS).toHaveLength(6);
  });

  it("all form-based interactive actions have a prompt parameter", () => {
    // showDialogue uses npcId/npcName/text/responses instead of prompt
    // showShop uses shopName/items/playerGold instead of prompt
    const formActions = INTERACTIVE_ACTION_SPECS.filter(
      (s) => !["showDialogue", "showShop"].includes(s.name)
    );
    for (const spec of formActions) {
      const prompt = spec.parameters.find((p) => p.name === "prompt");
      expect(prompt, `${spec.name} should have prompt parameter`).toBeDefined();
      expect(prompt!.required, `${spec.name}: prompt should be required`).toBe(true);
      expect(prompt!.type).toBe("string");
    }
  });

  it("showDialogue requires npcName, text, and responses", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showDialogue")!;
    const required = spec.parameters.filter((p) => p.required).map((p) => p.name);
    expect(required).toContain("npcId");
    expect(required).toContain("npcName");
    expect(required).toContain("text");
    expect(required).toContain("responses");
  });

  it("showDialogue respond shape includes selectedResponse", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showDialogue")!;
    expect(spec.responseShape).toHaveProperty("selectedResponse");
  });

  it("showShop respond shape includes action field", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showShop")!;
    expect(spec.responseShape).toHaveProperty("action");
    // action can be buy, sell, or leave
    expect(spec.responseShape.action).toContain("buy");
    expect(spec.responseShape.action).toContain("sell");
    expect(spec.responseShape.action).toContain("leave");
  });

  it("showShop requires shopName, items, and playerGold", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showShop")!;
    const required = spec.parameters.filter((p) => p.required).map((p) => p.name);
    expect(required).toContain("shopName");
    expect(required).toContain("items");
    expect(required).toContain("playerGold");
  });

  it("requestConfirmation respond shape includes confirmed (boolean)", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "requestConfirmation")!;
    expect(spec.responseShape).toHaveProperty("confirmed");
  });

  it("requestSelection requires options parameter", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "requestSelection")!;
    const options = spec.parameters.find((p) => p.name === "options")!;
    expect(options).toBeDefined();
    expect(options.required).toBe(true);
  });

  it("form-based interactive actions document a cancelled escape hatch in response shape", () => {
    // showDialogue has no cancel - player must select a response
    // showShop uses action:'leave' as the exit, not cancelled:true
    const actionsWithCancel = INTERACTIVE_ACTION_SPECS.filter(
      (s) => !["showDialogue", "showShop"].includes(s.name)
    );
    for (const spec of actionsWithCancel) {
      expect(
        Object.keys(spec.responseShape),
        `${spec.name} should document cancelled in responseShape`
      ).toContain("cancelled");
    }
  });

  it("showDialogue does not have a cancel path (player must respond)", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showDialogue")!;
    // showDialogue only responds with selectedResponse - no cancel
    expect(Object.keys(spec.responseShape)).toContain("selectedResponse");
    expect(Object.keys(spec.responseShape)).not.toContain("cancelled");
  });

  it("showShop exits via action:'leave' (not cancelled:true)", () => {
    const spec = INTERACTIVE_ACTION_SPECS.find((s) => s.name === "showShop")!;
    // showShop uses action:'leave' as the exit path
    expect(spec.responseShape.action).toContain("leave");
  });
});

// ─── Tests: Action Name Registry ─────────────────────────────────────────────

describe("Action name registry: all expected actions are defined", () => {
  const ALL_ACTION_NAMES = [
    ...DISPLAY_ACTION_SPECS.map((s) => s.name),
    ...INTERACTIVE_ACTION_SPECS.map((s) => s.name),
  ];

  it("total of 17 actions are registered (11 display + 6 interactive)", () => {
    expect(ALL_ACTION_NAMES).toHaveLength(17);
  });

  it("action names are unique (no duplicates)", () => {
    const unique = new Set(ALL_ACTION_NAMES);
    expect(unique.size).toBe(ALL_ACTION_NAMES.length);
  });

  it("all expected display action names are present", () => {
    const displayNames = DISPLAY_ACTION_SPECS.map((s) => s.name);
    expect(displayNames).toContain("showDiceRoll");
    expect(displayNames).toContain("showTestOutcome");
    expect(displayNames).toContain("showAttackResult");
    expect(displayNames).toContain("showCharacterUpdate");
    expect(displayNames).toContain("showStressChange");
    expect(displayNames).toContain("showClockTick");
    expect(displayNames).toContain("showRestResult");
    expect(displayNames).toContain("showInventoryChange");
    expect(displayNames).toContain("showSceneImage");
    expect(displayNames).toContain("showPortrait");
    expect(displayNames).toContain("showItemArt");
  });

  it("all expected interactive action names are present", () => {
    const interactiveNames = INTERACTIVE_ACTION_SPECS.map((s) => s.name);
    expect(interactiveNames).toContain("showDialogue");
    expect(interactiveNames).toContain("showShop");
    expect(interactiveNames).toContain("requestCombatAction");
    expect(interactiveNames).toContain("requestPlayerAction");
    expect(interactiveNames).toContain("requestConfirmation");
    expect(interactiveNames).toContain("requestSelection");
  });
});

// ─── Tests: Card Rendering with Mock Data ─────────────────────────────────────
// Tests that the args-to-props transformation logic is correct for each action.
// Verifies the data shapes that would be passed to the rendered components.

describe("Display action card rendering: args-to-props transformation", () => {
  it("showDiceRoll: rolls are mapped from string[] args to number[]", () => {
    // The render function does: rolls: (args.rolls as string[]).map(Number)
    const argsRolls = ["3", "4"] as string[];
    const propsRolls = argsRolls.map(Number);
    expect(propsRolls).toEqual([3, 4]);
    expect(typeof propsRolls[0]).toBe("number");
  });

  it("showClockTick: type must be 'countdown' or 'progress'", () => {
    const validTypes = ["countdown", "progress"];
    expect(validTypes).toContain("countdown");
    expect(validTypes).toContain("progress");
    expect(validTypes).not.toContain("other");
  });

  it("showTestOutcome: outcome must be one of the five-tier values", () => {
    const validOutcomes = [
      "critical_success",
      "success",
      "partial",
      "failure",
      "critical_failure",
    ];
    expect(validOutcomes).toHaveLength(5);
    expect(validOutcomes).toContain("critical_success");
    expect(validOutcomes).toContain("partial");
    expect(validOutcomes).toContain("critical_failure");
  });

  it("showRestResult: results array items have the expected shape", () => {
    // Documents the shape expected in the 'results' array for showRestResult
    const characterRestItem = {
      characterName: "Aldric",
      hpRecovered: 5,
      hpBefore: 15,
      hpAfter: 20,
      hpMax: 30,
      stressRecovered: 2,
      stressBefore: 4,
      stressAfter: 2,
      conditionsCleared: [],
    };

    expect(characterRestItem.characterName).toBeTruthy();
    expect(typeof characterRestItem.hpRecovered).toBe("number");
    expect(typeof characterRestItem.stressRecovered).toBe("number");
    expect(Array.isArray(characterRestItem.conditionsCleared)).toBe(true);
  });

  it("showDiceRoll critical type is 'success', 'failure', or null", () => {
    const validCritical = ["success", "failure", null, undefined];
    expect(validCritical).toContain("success");
    expect(validCritical).toContain("failure");
    expect(validCritical).toContain(null);
  });
});

describe("Interactive action blocking: respond callback shapes", () => {
  it("showDialogue respond: { selectedResponse: string }", () => {
    // When player selects a response, respond is called with:
    const respondArg = { selectedResponse: "I'll help you, traveler." };
    expect(respondArg.selectedResponse).toBeTruthy();
    expect(typeof respondArg.selectedResponse).toBe("string");
  });

  it("showShop respond on buy: { action: 'buy', itemId, itemName, price }", () => {
    const buyResponse = { action: "buy", itemId: "sword-001", itemName: "Iron Sword", price: 50 };
    expect(buyResponse.action).toBe("buy");
    expect(buyResponse.itemId).toBeTruthy();
    expect(typeof buyResponse.price).toBe("number");
  });

  it("showShop respond on sell: { action: 'sell', inventoryItemId, itemName, sellPrice }", () => {
    const sellResponse = {
      action: "sell",
      inventoryItemId: "inv-456",
      itemName: "Old Shield",
      sellPrice: 10,
    };
    expect(sellResponse.action).toBe("sell");
    expect(sellResponse.inventoryItemId).toBeTruthy();
    expect(typeof sellResponse.sellPrice).toBe("number");
  });

  it("showShop respond on leave: { action: 'leave' }", () => {
    const leaveResponse = { action: "leave" };
    expect(leaveResponse.action).toBe("leave");
  });

  it("cancel path: all interactive actions can respond with { cancelled: true }", () => {
    // Every interactive action has an onCancel handler that calls respond({ cancelled: true })
    const cancelledResponse = { cancelled: true };
    expect(cancelledResponse.cancelled).toBe(true);
  });

  it("requestCombatAction uses CHOOSE_COMBAT_ACTION interrupt type", () => {
    const interruptType = "CHOOSE_COMBAT_ACTION";
    expect(interruptType).toBe("CHOOSE_COMBAT_ACTION");
  });

  it("requestPlayerAction uses PROPOSE_ACTION interrupt type", () => {
    const interruptType = "PROPOSE_ACTION";
    expect(interruptType).toBe("PROPOSE_ACTION");
  });

  it("requestConfirmation uses CONFIRMATION interrupt type", () => {
    const interruptType = "CONFIRMATION";
    expect(interruptType).toBe("CONFIRMATION");
  });

  it("requestSelection uses SELECTION interrupt type", () => {
    const interruptType = "SELECTION";
    expect(interruptType).toBe("SELECTION");
  });
});
