"use client";

import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { RestContent } from "./types";

export interface RestStageProps {
  content: RestContent;
  onContinue?: () => void;
  className?: string;
}

const REST_LABELS = {
  short: "Short Rest",
  long: "Long Rest",
  camp: "Camp Rest",
} as const;

export function RestStage({
  content,
  onContinue,
  className,
}: RestStageProps) {
  const { restType, location, durationHours, partyStatus, flavor } = content;

  return (
    <div className={cn("flex-1 flex flex-col gap-2 p-4", className)}>
      {/* Rest header */}
      <PixelMotion
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
      >
        <PixelWindow variant="simple">
          <div className="p-2">
            <div className="font-pixel text-[12px]" style={{ color: "var(--accent)" }}>
              {REST_LABELS[restType]}
            </div>
            <div className="font-pixel text-[9px]" style={{ color: "var(--muted)" }}>
              {durationHours} hours{location ? ` at ${location}` : ""}
            </div>
            {flavor && (
              <div className="font-pixel text-[8px] mt-1" style={{ color: "var(--foreground)" }}>
                {flavor}
              </div>
            )}
          </div>
        </PixelWindow>
      </PixelMotion>

      {/* Party recovery status */}
      <div className="flex-1 space-y-2 overflow-y-auto">
        {partyStatus.map((member, idx) => {
          const hpRecovered = member.hpAfter.current - member.hpBefore.current;
          const hpPercent = Math.round(
            (member.hpAfter.current / member.hpAfter.max) * 100
          );

          return (
            <PixelMotion
              key={member.characterId}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              steps={4}
              duration="fast"
              style={{ animationDelay: `${idx * 100}ms` }}
            >
              <PixelWindow variant="simple">
                <div className="p-2">
                  <div className="font-pixel text-[10px] mb-1" style={{ color: "var(--foreground)" }}>
                    {member.characterName}
                  </div>

                  {/* HP bar */}
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-pixel text-[8px] w-8" style={{ color: "var(--muted)" }}>
                      HP
                    </span>
                    <div className="flex-1 h-2 bg-[var(--surface)]">
                      <PixelMotion
                        initial={{ width: `${Math.round((member.hpBefore.current / member.hpBefore.max) * 100)}%` }}
                        animate={{ width: `${hpPercent}%` }}
                        steps={8}
                        duration="slow"
                        className="h-full"
                        style={{ backgroundColor: hpPercent > 50 ? "#4ade80" : hpPercent > 25 ? "#fbbf24" : "#ef4444" }}
                      />
                    </div>
                    <span className="font-pixel text-[8px] w-16 text-right" style={{ color: "var(--foreground)" }}>
                      {member.hpAfter.current}/{member.hpAfter.max}
                      {hpRecovered > 0 && (
                        <span style={{ color: "#4ade80" }}> +{hpRecovered}</span>
                      )}
                    </span>
                  </div>

                  {/* Stress recovery */}
                  {member.stressRecovered > 0 && (
                    <div className="font-pixel text-[8px]" style={{ color: "#60a5fa" }}>
                      Stress -{member.stressRecovered}
                    </div>
                  )}

                  {/* Conditions cleared */}
                  {member.conditionsCleared.length > 0 && (
                    <div className="font-pixel text-[8px]" style={{ color: "#a78bfa" }}>
                      Cleared: {member.conditionsCleared.join(", ")}
                    </div>
                  )}
                </div>
              </PixelWindow>
            </PixelMotion>
          );
        })}
      </div>

      {/* Continue button */}
      <PixelMotion
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
      >
        <PixelMotion
          as="button"
          steps={4}
          duration="fast"
          whileHover={{ x: 4 }}
          className="w-full text-left p-2 font-pixel text-[10px] hover:bg-[var(--surface-elevated)]"
          style={{ color: "var(--foreground)" }}
          onClick={onContinue}
        >
          <span style={{ color: "var(--accent)" }}>▸</span> Continue
        </PixelMotion>
      </PixelMotion>
    </div>
  );
}

export default RestStage;
