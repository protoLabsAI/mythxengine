/**
 * Solo Wizard Types
 *
 * Type definitions and state management for the solo session creation wizard.
 */

import type { Abilities } from "@mythxengine/types";
import type { SoloSetupFailure } from "./setup";

/**
 * Archetype data from API
 */
export interface ArchetypeData {
  id: string;
  name: string;
  tagline: string;
  description: string;
  playstyle: string;
  imageUrl?: string;
  starting: {
    /** The world's own abilities, in the world's order (#1245). */
    abilities: Abilities;
    hp: number;
    maxHp: number;
  };
  startingItems: string[];
  features: Array<{
    id: string;
    name: string;
    description: string;
  }>;
}

/**
 * World data from API (subset of WorldCardProps)
 */
export interface WorldData {
  id: string;
  name: string;
  description?: string;
  genre: string;
  tier?: string;
}

/**
 * Playstyle options for AI party members
 */
export type PlaystyleOption = "tactical" | "roleplay" | "cautious" | "reckless";

/**
 * AI party member configuration
 */
export interface PartyMember {
  archetypeId: string;
  archetypeName: string;
  customName?: string; // Optional; submit resolves a suggestion or local fallback.
  playstyle?: PlaystyleOption; // Optional, defaults to 'tactical'
}

/**
 * Validate a character name (shared between player and AI party members)
 * @param name - The name to validate
 * @returns Error message if invalid, null if valid (empty is allowed for AI party members)
 */
export function validateCharacterName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null; // Empty is resolved when the wizard submits.
  if (trimmed.length < 2) return "Name must be at least 2 characters";
  if (trimmed.length > 30) return "Name must be 30 characters or less";
  if (!/^[a-zA-Z0-9\s'-]+$/.test(trimmed)) {
    return "Name can only contain letters, numbers, spaces, hyphens, and apostrophes";
  }
  return null;
}

/**
 * Wizard step number
 */
export type WizardStep = 1 | 2 | 3 | 4;

/**
 * Complete wizard state
 */
export interface WizardState {
  /** Current step (1-4) */
  step: WizardStep;
  /** Selected world ID */
  worldId: string | null;
  /** Selected world name */
  worldName: string | null;
  /** Selected archetype ID */
  archetypeId: string | null;
  /** Selected archetype name */
  archetypeName: string | null;
  /** Character name input */
  characterName: string;
  /** AI party configuration */
  aiParty: {
    enabled: boolean;
    members: PartyMember[];
  };
  /**
   * From "Start Adventure" until setup fails. There is no way back once
   * setup succeeds: the wizard is on its way into play and stays locked
   * until that page replaces it, so a press while it loads can't start a
   * second game.
   */
  isSubmitting: boolean;
  /**
   * Why the last "Start Adventure" didn't reach play. Cleared by any
   * edit or navigation; the setup attempt it describes is kept for a
   * retry until the choices change (see ./setup.ts).
   */
  error: SoloSetupFailure | null;
}

/**
 * Wizard action types
 */
export type WizardAction =
  | { type: "SELECT_WORLD"; worldId: string; worldName: string }
  /**
   * A world chosen for the player (e.g. `/new-game?worldId=abc`): selects
   * it and advances past world selection, but only while nothing is
   * selected yet — it never overwrites a world the player picked.
   */
  | { type: "PRESELECT_WORLD"; worldId: string; worldName: string }
  | { type: "SELECT_ARCHETYPE"; archetypeId: string; archetypeName: string }
  | { type: "SET_NAME"; name: string }
  | { type: "TOGGLE_PARTY"; enabled: boolean }
  | { type: "ADD_PARTY_MEMBER"; archetypeId: string; archetypeName: string }
  | { type: "REMOVE_PARTY_MEMBER"; archetypeId: string }
  | { type: "SET_PARTY_MEMBER_NAME"; archetypeId: string; name: string }
  | { type: "SET_PARTY_MEMBER_PLAYSTYLE"; archetypeId: string; playstyle: PlaystyleOption }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "GO_TO_STEP"; step: WizardStep }
  | { type: "SUBMIT_START" }
  | { type: "SUBMIT_ERROR"; failure: SoloSetupFailure }
  | { type: "CLEAR_ERROR" };

/**
 * Initial wizard state
 */
export const initialWizardState: WizardState = {
  step: 1,
  worldId: null,
  worldName: null,
  archetypeId: null,
  archetypeName: null,
  characterName: "",
  aiParty: {
    enabled: false,
    members: [],
  },
  isSubmitting: false,
  error: null,
};

/**
 * Wizard state reducer
 */
export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case "SELECT_WORLD":
      return {
        ...state,
        worldId: action.worldId,
        worldName: action.worldName,
        // Reset downstream selections when world changes
        archetypeId: null,
        archetypeName: null,
        aiParty: { enabled: false, members: [] },
        error: null,
      };

    case "PRESELECT_WORLD":
      if (state.worldId) return state;
      return wizardReducer(
        wizardReducer(state, {
          type: "SELECT_WORLD",
          worldId: action.worldId,
          worldName: action.worldName,
        }),
        { type: "NEXT" }
      );

    case "SELECT_ARCHETYPE":
      return {
        ...state,
        archetypeId: action.archetypeId,
        archetypeName: action.archetypeName,
        // Remove this archetype from AI party if it was selected
        aiParty: {
          ...state.aiParty,
          members: state.aiParty.members.filter((m) => m.archetypeId !== action.archetypeId),
        },
        error: null,
      };

    case "SET_NAME":
      return {
        ...state,
        characterName: action.name,
        error: null,
      };

    case "TOGGLE_PARTY":
      return {
        ...state,
        aiParty: {
          enabled: action.enabled,
          members: action.enabled ? state.aiParty.members : [],
        },
        error: null,
      };

    case "ADD_PARTY_MEMBER":
      // Don't add if already at max (3) or is player's archetype
      if (state.aiParty.members.length >= 3 || action.archetypeId === state.archetypeId) {
        return state;
      }
      // Don't add duplicates
      if (state.aiParty.members.some((m) => m.archetypeId === action.archetypeId)) {
        return state;
      }
      return {
        ...state,
        aiParty: {
          ...state.aiParty,
          members: [
            ...state.aiParty.members,
            { archetypeId: action.archetypeId, archetypeName: action.archetypeName },
          ],
        },
        error: null,
      };

    case "REMOVE_PARTY_MEMBER":
      return {
        ...state,
        aiParty: {
          ...state.aiParty,
          members: state.aiParty.members.filter((m) => m.archetypeId !== action.archetypeId),
        },
        error: null,
      };

    case "SET_PARTY_MEMBER_NAME":
      return {
        ...state,
        aiParty: {
          ...state.aiParty,
          members: state.aiParty.members.map((m) =>
            m.archetypeId === action.archetypeId
              ? { ...m, customName: action.name || undefined }
              : m
          ),
        },
        error: null,
      };

    case "SET_PARTY_MEMBER_PLAYSTYLE":
      return {
        ...state,
        aiParty: {
          ...state.aiParty,
          members: state.aiParty.members.map((m) =>
            m.archetypeId === action.archetypeId ? { ...m, playstyle: action.playstyle } : m
          ),
        },
        error: null,
      };

    case "NEXT":
      if (state.step < 4) {
        return {
          ...state,
          step: (state.step + 1) as WizardStep,
          error: null,
        };
      }
      return state;

    case "BACK":
      if (state.step > 1) {
        return {
          ...state,
          step: (state.step - 1) as WizardStep,
          error: null,
        };
      }
      return state;

    case "GO_TO_STEP":
      // Only allow going to steps that have completed prerequisites
      if (action.step === 1) {
        return { ...state, step: 1, error: null };
      }
      if (action.step === 2 && state.worldId) {
        return { ...state, step: 2, error: null };
      }
      if (action.step === 3 && state.worldId && state.archetypeId) {
        return { ...state, step: 3, error: null };
      }
      if (action.step === 4 && state.worldId && state.archetypeId) {
        return { ...state, step: 4, error: null };
      }
      return state;

    case "SUBMIT_START":
      return {
        ...state,
        isSubmitting: true,
        error: null,
      };

    case "SUBMIT_ERROR":
      return {
        ...state,
        isSubmitting: false,
        error: action.failure,
      };

    case "CLEAR_ERROR":
      return {
        ...state,
        error: null,
      };

    default:
      return state;
  }
}

/**
 * Step definitions for the wizard
 */
export const WIZARD_STEPS = [
  { step: 1 as const, label: "World", icon: "ui-globe" },
  { step: 2 as const, label: "Class", icon: "ui-star" },
  { step: 3 as const, label: "Name", icon: "ui-user" },
  { step: 4 as const, label: "Party", icon: "ui-users" },
] as const;

/**
 * Check if a step can be navigated to
 */
export function canNavigateToStep(state: WizardState, targetStep: WizardStep): boolean {
  switch (targetStep) {
    case 1:
      return true;
    case 2:
      return !!state.worldId;
    case 3:
      return !!state.worldId && !!state.archetypeId;
    case 4:
      // Name is optional (see canProceed case 3 and GO_TO_STEP) — blank names
      // are auto-generated on submit.
      return !!state.worldId && !!state.archetypeId;
    default:
      return false;
  }
}

/**
 * Check if current step is valid to proceed
 */
export function canProceed(state: WizardState): boolean {
  switch (state.step) {
    case 1:
      return !!state.worldId;
    case 2:
      return !!state.archetypeId;
    case 3:
      // Name is optional — blank names are auto-generated on submit
      return true;
    case 4:
      // Step 4 is always valid (party is optional)
      return true;
    default:
      return false;
  }
}
