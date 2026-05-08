"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

export interface SceneFrameCardProps {
  locationName: string;
  timeContext?: string;
  atmosphere?: string;
  opening?: string;
  layout?: "splash" | "exploration" | "dialogue" | "combat" | "transition";
  imageUrl?: string;
  status?: "complete" | "executing" | "inProgress";
  className?: string;
}

const LAYOUT_ACCENT: Record<NonNullable<SceneFrameCardProps["layout"]>, string> = {
  splash: "border-(--accent)/60",
  exploration: "border-(--primary)/50",
  dialogue: "border-(--secondary)/50",
  combat: "border-(--danger)/60",
  transition: "border-(--foreground-muted)/40",
};

export function SceneFrameCard({
  locationName,
  timeContext,
  atmosphere,
  opening,
  layout = "exploration",
  imageUrl,
  status = "complete",
  className,
}: SceneFrameCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-(--accent) border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-(--foreground-muted)">
            Framing the scene...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 rounded-none border-2 bg-(--surface) overflow-hidden",
        LAYOUT_ACCENT[layout],
        className
      )}
    >
      {imageUrl && (
        <div className="w-full bg-(--surface-elevated) border-b-2 border-(--primary)/30">
          <img
            src={imageUrl}
            alt={locationName}
            className="w-full h-auto block"
            style={{ imageRendering: "pixelated", maxHeight: 280, objectFit: "cover" }}
          />
        </div>
      )}
      <div className="p-4">
        <div className="flex items-center gap-2">
          <Icon name="ui-arrow-right" size="xs" className="text-(--primary)" />
          <span className="text-[length:var(--typo-heading)] font-pixel uppercase tracking-wider text-(--primary)">
            {locationName}
          </span>
        </div>
        {(timeContext || atmosphere) && (
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[length:var(--typo-body)] font-pixel text-(--foreground-muted)">
            {timeContext && <span>{timeContext}</span>}
            {atmosphere && <span className="italic">{atmosphere}</span>}
          </div>
        )}
        {opening && (
          <p className={cn(typo.body, "mt-3 text-(--foreground-secondary) italic leading-relaxed")}>
            {opening}
          </p>
        )}
      </div>
    </PixelMotion>
  );
}
