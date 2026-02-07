"use client";

import { useStage } from "@/contexts/StageContext";
import { cn } from "@/lib/utils";
import { WelcomeStage } from "./WelcomeStage";
import { NarrativeStage } from "./NarrativeStage";
import { DialogueStage } from "./DialogueStage";
import { MediaStage } from "./MediaStage";
import { RollStage } from "./RollStage";
import { CombatStage } from "./CombatStage";
import { ShopStage } from "./ShopStage";
import { RestStage } from "./RestStage";
import type { StageType } from "./types";

export interface MainStageProps {
  /** Additional CSS classes */
  className?: string;
  /** Callback when dialogue response is selected */
  onDialogueResponse?: (response: string) => void;
  /** Callback when combat command is selected */
  onCombatCommand?: (command: string) => void;
  /** Callback when shop item is purchased */
  onShopBuy?: (item: { itemId: string; name: string; price: number }) => void;
  /** Callback when leaving a shop */
  onShopLeave?: () => void;
  /** Callback when continuing from rest */
  onRestContinue?: () => void;
}

/**
 * MainStage - Stage container/switcher component
 *
 * Renders the appropriate stage component based on the current stage type
 * from StageContext. All stages use pixel-perfect styling with PixelWindow.
 *
 * @example
 * ```tsx
 * <MainStage
 *   className="flex-1"
 *   onDialogueResponse={(r) => handleResponse(r)}
 * />
 * ```
 */
export function MainStage({
  className,
  onDialogueResponse,
  onCombatCommand,
  onShopBuy,
  onShopLeave,
  onRestContinue,
}: MainStageProps) {
  const { state } = useStage();
  const { currentStage, content } = state;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden",
        "bg-[var(--background)]",
        className
      )}
    >
      {renderStage(currentStage, content, {
        onDialogueResponse,
        onCombatCommand,
        onShopBuy,
        onShopLeave,
        onRestContinue,
      })}
    </div>
  );
}

/**
 * Render the appropriate stage component
 */
function renderStage(
  stage: StageType,
  content: ReturnType<typeof useStage>["state"]["content"],
  callbacks: {
    onDialogueResponse?: (response: string) => void;
    onCombatCommand?: (command: string) => void;
    onShopBuy?: (item: { itemId: string; name: string; price: number }) => void;
    onShopLeave?: () => void;
    onRestContinue?: () => void;
  }
) {
  switch (stage) {
    case "welcome":
      return (
        <WelcomeStage
          content={content?.type === "welcome" ? content.data : undefined}
        />
      );

    case "narrative":
      return (
        <NarrativeStage
          content={content?.type === "narrative" ? content.data : { text: "" }}
        />
      );

    case "dialogue":
      return (
        <DialogueStage
          content={
            content?.type === "dialogue"
              ? content.data
              : { npcId: "", npcName: "Unknown", text: "" }
          }
          onSelectResponse={callbacks.onDialogueResponse}
        />
      );

    case "media":
      return (
        <MediaStage
          content={
            content?.type === "media"
              ? content.data
              : { url: "", mediaType: "image" }
          }
        />
      );

    case "roll":
      return (
        <RollStage
          content={
            content?.type === "roll"
              ? content.data
              : { expression: "", rolls: [], total: 0, outcome: "failure" }
          }
        />
      );

    case "combat":
      return <CombatStage onCommand={callbacks.onCombatCommand} />;

    case "shop":
      return (
        <ShopStage
          content={
            content?.type === "shop"
              ? content.data
              : { shopName: "Shop", items: [], playerGold: 0 }
          }
          onBuy={callbacks.onShopBuy}
          onLeave={callbacks.onShopLeave}
        />
      );

    case "rest":
      return (
        <RestStage
          content={
            content?.type === "rest"
              ? content.data
              : { restType: "short", durationHours: 1, partyStatus: [] }
          }
          onContinue={callbacks.onRestContinue}
        />
      );

    default: {
      // Exhaustive check - this should never happen
      const _exhaustive: never = stage;
      return (
        <WelcomeStage
          content={{ title: "UNKNOWN STAGE", subtitle: `Stage: ${_exhaustive}` }}
        />
      );
    }
  }
}

export default MainStage;
