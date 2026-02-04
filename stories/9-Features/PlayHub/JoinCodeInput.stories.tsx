import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { JoinCodeInput } from "@/components/play-hub/JoinCodeInput";

/**
 * JoinCodeInput provides a form for entering session join codes.
 * Includes validation, loading states, and error handling.
 */
const meta: Meta<typeof JoinCodeInput> = {
  title: "9 Features/PlayHub/JoinCodeInput",
  component: JoinCodeInput,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ width: "400px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof JoinCodeInput>;

/**
 * Default empty state
 */
export const Default: Story = {
  args: {
    autoNavigate: false,
    onJoin: (code) => {
      console.log("[Story] Join code submitted:", code);
      alert(`Joining with code: ${code}`);
    },
  },
};

/**
 * Custom placeholder
 */
export const CustomPlaceholder: Story = {
  args: {
    placeholder: "XXXX-XXXX",
    autoNavigate: false,
    onJoin: (code) => console.log("Code:", code),
  },
};

/**
 * With error message
 */
export const WithError: Story = {
  args: {
    error: "Invalid join code. Please check and try again.",
    autoNavigate: false,
  },
};

/**
 * Disabled state
 */
export const Disabled: Story = {
  args: {
    disabled: true,
    autoNavigate: false,
  },
};

/**
 * Simulated loading state
 */
export const Loading: Story = {
  render: () => {
    const [isLoading, setIsLoading] = useState(false);

    const handleJoin = async (code: string) => {
      console.log("[Story] Joining with code:", code);
      setIsLoading(true);
      // Simulate API call
      await new Promise((resolve) => setTimeout(resolve, 2000));
      setIsLoading(false);
      alert(`Successfully joined with code: ${code}`);
    };

    return (
      <div>
        <p className="text-xs text-[var(--foreground-muted)] mb-4">
          Enter &quot;ABC123&quot; and click JOIN to see loading state
        </p>
        <JoinCodeInput onJoin={handleJoin} autoNavigate={false} />
        {isLoading && (
          <p className="mt-4 text-sm text-[var(--foreground-muted)]">
            Connecting to session...
          </p>
        )}
      </div>
    );
  },
};

/**
 * Validation demo
 */
export const ValidationDemo: Story = {
  render: () => {
    const [result, setResult] = useState<string | null>(null);

    return (
      <div>
        <p className="text-xs text-[var(--foreground-muted)] mb-4">
          Try entering invalid codes (too short, special characters, etc.)
        </p>
        <JoinCodeInput
          autoNavigate={false}
          onJoin={(code) => {
            setResult(`Valid code accepted: ${code}`);
          }}
        />
        {result && (
          <p className="mt-4 text-sm text-[var(--success)]">{result}</p>
        )}
      </div>
    );
  },
};

/**
 * Complete hub section with input
 */
export const InContext: Story = {
  render: () => (
    <div style={{ width: "500px" }}>
      <div className="p-6 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
        <h2 className="font-pixel text-sm text-[var(--foreground)] mb-4">
          Quick Join
        </h2>
        <JoinCodeInput
          autoNavigate={false}
          onJoin={(code) => alert(`Joining: ${code}`)}
        />

        <div className="mt-6 pt-6 border-t border-[var(--foreground-muted)]/20">
          <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
            Don&apos;t have a code?{" "}
            <button
              type="button"
              className="text-[var(--primary)] hover:underline"
            >
              Browse active sessions
            </button>{" "}
            or{" "}
            <button
              type="button"
              className="text-[var(--primary)] hover:underline"
            >
              start a new game
            </button>
          </p>
        </div>
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};
