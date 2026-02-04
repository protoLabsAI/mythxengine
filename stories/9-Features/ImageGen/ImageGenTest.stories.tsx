import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useCallback, useEffect, useRef } from "react";
import { ImageGenTest } from "@/components/imagegen/ImageGenTest";
import type {
  ImageGenProgress,
  ImageGenResult,
  ImageGenError,
  ImageGenOptions,
} from "@/hooks/useImageGen";

// Mock data
const MOCK_IDLE_PROGRESS: ImageGenProgress = {
  phase: "idle",
  step: 0,
  totalSteps: 30,
  progress: 0,
  message: "Ready to generate",
};

const MOCK_GENERATING_PROGRESS: ImageGenProgress = {
  phase: "generating",
  step: 15,
  totalSteps: 30,
  progress: 50,
  message: "Generating image...",
  eta: 12,
};

const MOCK_COMPLETE_PROGRESS: ImageGenProgress = {
  phase: "complete",
  step: 30,
  totalSteps: 30,
  progress: 100,
  message: "Complete",
};

const MOCK_RESULT: ImageGenResult = {
  requestId: "test-request-123",
  imageUrl: "https://picsum.photos/seed/fantasy/1024/1024",
  mediaId: "media-456",
  width: 1024,
  height: 1024,
  seed: 42424242,
  generationTimeMs: 8432,
};

const MOCK_ERROR: ImageGenError = {
  requestId: "test-request-123",
  error: "GPU memory exhausted during generation",
  code: "GPU_ERROR",
};

/**
 * ImageGenTest provides a comprehensive UI for testing the SDXL image
 * generation service with all available settings and real-time progress.
 */
const meta: Meta<typeof ImageGenTest> = {
  title: "9 Features/ImageGen/ImageGenTest",
  component: ImageGenTest,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="p-4 bg-[var(--background)] min-h-[600px]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ImageGenTest>;

/**
 * Interactive story with simulated generation lifecycle
 */
export const Interactive: Story = {
  render: () => {
    const [progress, setProgress] = useState<ImageGenProgress>(MOCK_IDLE_PROGRESS);
    const [result, setResult] = useState<ImageGenResult | null>(null);
    const [error, setError] = useState<ImageGenError | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    const handleGenerate = useCallback((options: ImageGenOptions) => {
      setResult(null);
      setError(null);
      setIsGenerating(true);

      const totalSteps = options.steps ?? 30;
      let currentStep = 0;

      setProgress({
        phase: "queued",
        step: 0,
        totalSteps,
        progress: 0,
        message: "Request queued...",
      });

      setTimeout(() => {
        setProgress({
          phase: "loading",
          step: 0,
          totalSteps,
          progress: 0,
          message: "Loading model...",
        });
      }, 500);

      setTimeout(() => {
        intervalRef.current = setInterval(() => {
          currentStep++;
          const prog = (currentStep / totalSteps) * 100;

          if (currentStep >= totalSteps) {
            clearInterval(intervalRef.current!);
            setProgress({
              phase: "complete",
              step: totalSteps,
              totalSteps,
              progress: 100,
              message: "Complete",
            });
            setResult({
              requestId: "mock-" + Date.now(),
              imageUrl: `https://picsum.photos/seed/${Date.now()}/${options.width ?? 1024}/${options.height ?? 1024}`,
              mediaId: "media-" + Date.now(),
              width: options.width ?? 1024,
              height: options.height ?? 1024,
              seed: options.seed ?? Math.floor(Math.random() * 2147483647),
              generationTimeMs: totalSteps * 150 + 2000,
            });
            setIsGenerating(false);
          } else {
            setProgress({
              phase: "generating",
              step: currentStep,
              totalSteps,
              progress: prog,
              message: `Generating step ${currentStep}/${totalSteps}...`,
              eta: ((totalSteps - currentStep) * 150) / 1000,
            });
          }
        }, 150);
      }, 1500);
    }, []);

    const handleCancel = useCallback(() => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setIsGenerating(false);
      setProgress(MOCK_IDLE_PROGRESS);
      setError({ requestId: "cancelled", error: "Cancelled by user", code: "CANCELLED" });
    }, []);

    const handleReset = useCallback(() => {
      setProgress(MOCK_IDLE_PROGRESS);
      setResult(null);
      setError(null);
    }, []);

    useEffect(() => {
      return () => {
        if (intervalRef.current) clearInterval(intervalRef.current);
      };
    }, []);

    return (
      <ImageGenTest
        progress={progress}
        result={result}
        error={error}
        isGenerating={isGenerating}
        isConnected={true}
        connectionState="connected"
        onGenerate={handleGenerate}
        onCancel={handleCancel}
        onReset={handleReset}
      />
    );
  },
};

/**
 * Default idle state
 */
export const Idle: Story = {
  args: {
    progress: MOCK_IDLE_PROGRESS,
    result: null,
    error: null,
    isGenerating: false,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => console.log("Generate clicked"),
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Generating state with progress
 */
export const Generating: Story = {
  args: {
    progress: MOCK_GENERATING_PROGRESS,
    result: null,
    error: null,
    isGenerating: true,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => console.log("Cancel clicked"),
    onReset: () => {},
  },
};

/**
 * Complete state with result
 */
export const Complete: Story = {
  args: {
    progress: MOCK_COMPLETE_PROGRESS,
    result: MOCK_RESULT,
    error: null,
    isGenerating: false,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => console.log("Reset clicked"),
  },
};

/**
 * Error state
 */
export const Error: Story = {
  args: {
    progress: { ...MOCK_IDLE_PROGRESS, phase: "error", message: "Generation failed" },
    result: null,
    error: MOCK_ERROR,
    isGenerating: false,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => console.log("Reset clicked"),
  },
};

/**
 * Disconnected state
 */
export const Disconnected: Story = {
  args: {
    progress: MOCK_IDLE_PROGRESS,
    result: null,
    error: null,
    isGenerating: false,
    isConnected: false,
    connectionState: "disconnected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};
