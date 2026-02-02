import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { GenerationProgress } from "../../apps/web/src/components/generate/generation-progress";
import type { GenerationStatus } from "../../apps/web/src/types/generation";

/**
 * GenerationProgress displays the multi-phase world generation progress.
 * Shows current phase, overall progress, and phase-by-phase status.
 */
const meta: Meta<typeof GenerationProgress> = {
  title: "Generate/GenerationProgress",
  component: GenerationProgress,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof GenerationProgress>;

/**
 * Helper to create status objects
 */
const createStatus = (
  phase: GenerationStatus["phase"],
  message: string,
  progress?: number,
  error?: string
): GenerationStatus => ({
  phase,
  message,
  progress,
  error,
});

/**
 * Idle state - before generation starts
 */
export const Idle: Story = {
  args: {
    status: createStatus("idle", "Ready to generate"),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Seed phase - creating world foundation
 */
export const SeedPhase: Story = {
  args: {
    status: createStatus("seed", "Creating world foundation...", 10),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Wave 1 - generating core content
 */
export const Wave1Phase: Story = {
  args: {
    status: createStatus("wave1", "Generating archetypes, monsters, items...", 35),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Wave 2 - generating narrative content
 */
export const Wave2Phase: Story = {
  args: {
    status: createStatus("wave2", "Creating situations and story arcs...", 60),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Assembly phase - building world pack
 */
export const AssemblyPhase: Story = {
  args: {
    status: createStatus("assembly", "Assembling world pack...", 85),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Complete state - generation finished
 */
export const Complete: Story = {
  args: {
    status: createStatus("complete", "World created successfully!", 100),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Error state - generic error
 */
export const Error: Story = {
  args: {
    status: createStatus(
      "error",
      "Generation failed",
      undefined,
      "An unexpected error occurred during world generation."
    ),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * Error state - service unavailable
 */
export const ServiceUnavailable: Story = {
  args: {
    status: createStatus(
      "error",
      "Agent server not running",
      undefined,
      "Service unavailable - the agent server is not running."
    ),
  },
  render: (args) => (
    <div className="w-[500px]">
      <GenerationProgress {...args} />
    </div>
  ),
};

/**
 * All phases showcase
 */
export const AllPhases: Story = {
  render: () => {
    const phases: GenerationStatus[] = [
      createStatus("idle", "Ready to generate"),
      createStatus("seed", "Creating world foundation...", 10),
      createStatus("wave1", "Generating archetypes, monsters, items...", 35),
      createStatus("wave2", "Creating situations and story arcs...", 60),
      createStatus("assembly", "Assembling world pack...", 85),
      createStatus("complete", "World created successfully!", 100),
    ];

    return (
      <div className="w-[500px] space-y-8">
        <h2 className="text-lg font-medium text-gray-200 mb-4">
          Generation Phases
        </h2>
        {phases.map((status, i) => (
          <div key={i}>
            <div className="text-xs text-gray-500 mb-2 uppercase">
              {status.phase}
            </div>
            <GenerationProgress status={status} />
          </div>
        ))}
      </div>
    );
  },
};

/**
 * Progress animation simulation
 */
export const ProgressSimulation: Story = {
  render: () => {
    const [progress, setProgress] = React.useState(0);
    const [phase, setPhase] = React.useState<GenerationStatus["phase"]>("seed");

    React.useEffect(() => {
      const interval = setInterval(() => {
        setProgress((prev) => {
          const next = prev + 5;
          if (next >= 100) {
            setPhase("complete");
            clearInterval(interval);
            return 100;
          }
          if (next >= 85) setPhase("assembly");
          else if (next >= 60) setPhase("wave2");
          else if (next >= 35) setPhase("wave1");
          return next;
        });
      }, 500);

      return () => clearInterval(interval);
    }, []);

    const messages: Record<GenerationStatus["phase"], string> = {
      idle: "Ready to generate",
      seed: "Creating world foundation...",
      wave1: "Generating archetypes, monsters, items...",
      wave2: "Creating situations and story arcs...",
      assembly: "Assembling world pack...",
      complete: "World created successfully!",
      error: "Generation failed",
    };

    return (
      <div className="w-[500px]">
        <div className="text-sm text-gray-400 mb-4">
          Simulating generation progress...
        </div>
        <GenerationProgress
          status={{
            phase,
            message: messages[phase],
            progress,
          }}
        />
      </div>
    );
  },
};
