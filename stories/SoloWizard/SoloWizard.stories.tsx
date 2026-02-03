import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { WizardProgress } from "../../apps/web/src/components/solo-wizard/WizardProgress";
import { CharacterNameStep } from "../../apps/web/src/components/solo-wizard/CharacterNameStep";
import { ArchetypeCard } from "../../apps/web/src/components/solo-wizard/ArchetypeSelectionStep";
import {
  initialWizardState,
  wizardReducer,
  canProceed,
  type ArchetypeData,
} from "../../apps/web/src/components/solo-wizard/types";

/**
 * The complete Solo Wizard flow for creating a new solo adventure.
 * This demonstrates the full wizard experience with all steps.
 */
const meta: Meta = {
  title: "SoloWizard/SoloWizard",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

/**
 * Sample archetypes for the demo
 */
const sampleArchetypes: ArchetypeData[] = [
  {
    id: "warrior",
    name: "Warrior",
    tagline: "Master of martial combat",
    description: "A skilled fighter trained in the ways of war.",
    playstyle: "Frontline tank and damage dealer",
    starting: { abilities: { STR: 2, AGI: 1, WIT: -1, CON: 2 }, hp: 14, maxHp: 14 },
    startingItems: ["Longsword", "Shield"],
    features: [{ id: "f1", name: "Battle Cry", description: "Intimidate enemies" }],
  },
  {
    id: "mage",
    name: "Mage",
    tagline: "Wielder of arcane power",
    description: "A scholar who has unlocked the secrets of magic.",
    playstyle: "Ranged damage and utility spells",
    starting: { abilities: { STR: -1, AGI: 0, WIT: 3, CON: 0 }, hp: 8, maxHp: 8 },
    startingItems: ["Staff", "Spellbook"],
    features: [{ id: "f1", name: "Arcane Bolt", description: "Ranged attack dealing 1d8 damage" }],
  },
  {
    id: "rogue",
    name: "Rogue",
    tagline: "Shadow and steel",
    description: "A cunning operative skilled in stealth.",
    playstyle: "High burst damage from stealth",
    starting: { abilities: { STR: 0, AGI: 3, WIT: 1, CON: -1 }, hp: 10, maxHp: 10 },
    startingItems: ["Daggers", "Lockpicks"],
    features: [{ id: "f1", name: "Sneak Attack", description: "Deal extra damage from stealth" }],
  },
];

/**
 * Wrapper component for the full wizard experience
 */
function WizardDemo({ initialStep = 1 }: { initialStep?: 1 | 2 | 3 | 4 }) {
  const [state, dispatch] = React.useReducer(wizardReducer, {
    ...initialWizardState,
    step: initialStep,
    // Pre-fill based on step
    ...(initialStep >= 2 && { worldId: "dark-fantasy", worldName: "Dark Fantasy" }),
    ...(initialStep >= 3 && { archetypeId: "warrior", archetypeName: "Warrior" }),
    ...(initialStep >= 4 && { characterName: "Aldric" }),
  });

  const containerStyle: React.CSSProperties = {
    minHeight: "100vh",
    backgroundColor: "var(--background)",
    padding: "24px",
  };

  const headerStyle: React.CSSProperties = {
    borderBottom: "2px solid var(--foreground-muted)",
    paddingBottom: "16px",
    marginBottom: "24px",
  };

  const contentStyle: React.CSSProperties = {
    maxWidth: "800px",
    margin: "0 auto",
  };

  const navStyle: React.CSSProperties = {
    display: "flex",
    justifyContent: "space-between",
    marginTop: "32px",
    paddingTop: "16px",
    borderTop: "2px solid var(--foreground-muted)",
  };

  const buttonStyle: React.CSSProperties = {
    padding: "8px 16px",
    fontFamily: "var(--font-pixel)",
    fontSize: "12px",
    border: "2px solid var(--foreground)",
    backgroundColor: "var(--surface)",
    cursor: "pointer",
  };

  const primaryButtonStyle: React.CSSProperties = {
    ...buttonStyle,
    backgroundColor: "var(--primary)",
    color: "var(--primary-foreground)",
  };

  return (
    <div style={containerStyle}>
      <div style={contentStyle}>
        <header style={headerStyle}>
          <h1 style={{ fontFamily: "var(--font-pixel)", fontSize: "18px", color: "var(--foreground)" }}>
            New Solo Adventure
          </h1>
        </header>

        <WizardProgress
          state={state}
          onStepClick={(step) => dispatch({ type: "GO_TO_STEP", step })}
        />

        <div style={{ marginTop: "32px" }}>
          {state.step === 1 && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ fontFamily: "var(--font-pixel)", marginBottom: "16px" }}>Choose Your World</h2>
              <p style={{ color: "var(--foreground-muted)", marginBottom: "24px" }}>
                (World selection would go here - uses WorldCard components)
              </p>
              <button
                style={primaryButtonStyle}
                onClick={() => {
                  dispatch({ type: "SELECT_WORLD", worldId: "dark-fantasy", worldName: "Dark Fantasy" });
                }}
              >
                Select Dark Fantasy
              </button>
            </div>
          )}

          {state.step === 2 && (
            <div>
              <h2 style={{ fontFamily: "var(--font-pixel)", textAlign: "center", marginBottom: "24px" }}>
                Choose Your Class
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
                {sampleArchetypes.map((archetype) => (
                  <ArchetypeCard
                    key={archetype.id}
                    archetype={archetype}
                    selected={state.archetypeId === archetype.id}
                    onClick={() => dispatch({ type: "SELECT_ARCHETYPE", archetypeId: archetype.id, archetypeName: archetype.name })}
                  />
                ))}
              </div>
            </div>
          )}

          {state.step === 3 && (
            <CharacterNameStep
              characterName={state.characterName}
              onNameChange={(name) => dispatch({ type: "SET_NAME", name })}
              worldName={state.worldName}
              archetypeName={state.archetypeName}
            />
          )}

          {state.step === 4 && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ fontFamily: "var(--font-pixel)", marginBottom: "16px" }}>Configure Party</h2>
              <p style={{ color: "var(--foreground-muted)", marginBottom: "24px" }}>
                (Party configuration would go here)
              </p>
              <div style={{
                padding: "24px",
                border: "2px solid var(--foreground-muted)",
                backgroundColor: "var(--surface)",
                maxWidth: "400px",
                margin: "0 auto"
              }}>
                <p style={{ fontFamily: "var(--font-pixel)", marginBottom: "8px" }}>Character Summary:</p>
                <p>Name: {state.characterName}</p>
                <p>Class: {state.archetypeName}</p>
                <p>World: {state.worldName}</p>
              </div>
            </div>
          )}
        </div>

        <nav style={navStyle}>
          <button
            style={{ ...buttonStyle, opacity: state.step === 1 ? 0.5 : 1 }}
            disabled={state.step === 1}
            onClick={() => dispatch({ type: "BACK" })}
          >
            Back
          </button>

          {state.step < 4 ? (
            <button
              style={{ ...primaryButtonStyle, opacity: canProceed(state) ? 1 : 0.5 }}
              disabled={!canProceed(state)}
              onClick={() => dispatch({ type: "NEXT" })}
            >
              Next
            </button>
          ) : (
            <button
              style={{ ...primaryButtonStyle, backgroundColor: "var(--success)" }}
              onClick={() => alert("Starting adventure!")}
            >
              Start Adventure
            </button>
          )}
        </nav>
      </div>
    </div>
  );
}

/**
 * Step 1 - World Selection
 */
export const Step1_WorldSelection: StoryObj = {
  render: () => <WizardDemo initialStep={1} />,
};

/**
 * Step 2 - Archetype Selection
 */
export const Step2_ArchetypeSelection: StoryObj = {
  render: () => <WizardDemo initialStep={2} />,
};

/**
 * Step 3 - Character Name
 */
export const Step3_CharacterName: StoryObj = {
  render: () => <WizardDemo initialStep={3} />,
};

/**
 * Step 4 - Party Configuration
 */
export const Step4_PartyConfig: StoryObj = {
  render: () => <WizardDemo initialStep={4} />,
};

/**
 * Full Flow - Start from beginning
 */
export const FullFlow: StoryObj = {
  render: () => <WizardDemo initialStep={1} />,
};
