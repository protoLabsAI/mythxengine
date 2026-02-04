import type { Meta, StoryObj } from "@storybook/react";
import { useState, useCallback, useEffect, useRef } from "react";
import { ImageGenTest, type ImageGenTestProps } from "./ImageGenTest";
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

const MOCK_ERROR_PROGRESS: ImageGenProgress = {
  phase: "error",
  step: 0,
  totalSteps: 30,
  progress: 0,
  message: "GPU memory exhausted",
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

// Mock wrapper that simulates generation lifecycle
function MockImageGenTest(
  props: Partial<ImageGenTestProps> & { simulateGeneration?: boolean }
) {
  const { simulateGeneration = false, ...overrides } = props;
  const [progress, setProgress] = useState<ImageGenProgress>(
    overrides.progress ?? MOCK_IDLE_PROGRESS
  );
  const [result, setResult] = useState<ImageGenResult | null>(
    overrides.result ?? null
  );
  const [error, setError] = useState<ImageGenError | null>(
    overrides.error ?? null
  );
  const [isGenerating, setIsGenerating] = useState(
    overrides.isGenerating ?? false
  );
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const handleGenerate = useCallback(
    (options: ImageGenOptions) => {
      if (!simulateGeneration) {
        console.log("[Mock] Generate called with:", options);
        return;
      }

      // Reset state
      setResult(null);
      setError(null);
      setIsGenerating(true);

      const totalSteps = options.steps ?? 30;
      let currentStep = 0;

      // Simulate progress phases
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
        // Start generating
        intervalRef.current = setInterval(() => {
          currentStep++;
          const prog = (currentStep / totalSteps) * 100;

          if (currentStep >= totalSteps) {
            clearInterval(intervalRef.current!);

            // Refining phase
            setProgress({
              phase: "refining",
              step: totalSteps,
              totalSteps,
              progress: 95,
              message: "Refining image...",
            });

            setTimeout(() => {
              setProgress({
                phase: "uploading",
                step: totalSteps,
                totalSteps,
                progress: 98,
                message: "Uploading to storage...",
              });

              setTimeout(() => {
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
              }, 500);
            }, 800);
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
    },
    [simulateGeneration]
  );

  const handleCancel = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
    setIsGenerating(false);
    setProgress({
      phase: "idle",
      step: 0,
      totalSteps: 30,
      progress: 0,
      message: "Cancelled",
    });
    setError({
      requestId: "mock-cancelled",
      error: "Generation cancelled by user",
      code: "CANCELLED",
    });
  }, []);

  const handleReset = useCallback(() => {
    setProgress(MOCK_IDLE_PROGRESS);
    setResult(null);
    setError(null);
    setIsGenerating(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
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
      {...overrides}
    />
  );
}

const meta: Meta<typeof ImageGenTest> = {
  title: "ImageGen/ImageGenTest",
  component: ImageGenTest,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="p-8 bg-[var(--background)] min-h-screen">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ImageGenTest>;

/**
 * Default idle state - ready to generate
 */
export const Default: Story = {
  render: () => <MockImageGenTest />,
};

/**
 * Interactive story with simulated generation
 * Click "Generate" to see the full generation lifecycle
 */
export const Interactive: Story = {
  render: () => <MockImageGenTest simulateGeneration />,
};

/**
 * Generating state - shows progress during image generation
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
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Complete state - shows generated image result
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
    onReset: () => {},
  },
};

/**
 * Error state - shows error message
 */
export const Error: Story = {
  args: {
    progress: MOCK_ERROR_PROGRESS,
    result: null,
    error: MOCK_ERROR,
    isGenerating: false,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Disconnected state - WebSocket not connected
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

/**
 * Connecting state - WebSocket connecting
 */
export const Connecting: Story = {
  args: {
    progress: MOCK_IDLE_PROGRESS,
    result: null,
    error: null,
    isGenerating: false,
    isConnected: false,
    connectionState: "connecting",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Loading phase - model being loaded
 */
export const LoadingModel: Story = {
  args: {
    progress: {
      phase: "loading",
      step: 0,
      totalSteps: 30,
      progress: 0,
      message: "Loading SDXL model...",
    },
    result: null,
    error: null,
    isGenerating: true,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Refining phase - post-processing
 */
export const Refining: Story = {
  args: {
    progress: {
      phase: "refining",
      step: 30,
      totalSteps: 30,
      progress: 95,
      message: "Refining with VAE...",
    },
    result: null,
    error: null,
    isGenerating: true,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};

/**
 * Queue full error
 */
export const QueueFull: Story = {
  args: {
    progress: {
      phase: "error",
      step: 0,
      totalSteps: 30,
      progress: 0,
      message: "Queue is full",
    },
    result: null,
    error: {
      requestId: "test-123",
      error: "Image generation queue is full. Please try again later.",
      code: "QUEUE_FULL",
    },
    isGenerating: false,
    isConnected: true,
    connectionState: "connected",
    onGenerate: () => {},
    onCancel: () => {},
    onReset: () => {},
  },
};
