"use client";

import type { UIMessage } from "ai";
import { Icon } from "@mythxengine/mythx-theme";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import type { ActSummary } from "@/types/acts";

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;

function toRoman(n: number): string {
  if (n >= 1 && n <= 10) return ROMAN_NUMERALS[n - 1];
  return String(n);
}

interface ActSummaryCardProps {
  act: ActSummary;
  expanded: boolean;
  loading: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  messages?: unknown[];
  renderMessages?: (messages: UIMessage[]) => React.ReactNode;
}

export function ActSummaryCard({
  act,
  expanded,
  loading,
  onExpand,
  onCollapse,
  messages,
  renderMessages,
}: ActSummaryCardProps) {
  const roman = toRoman(act.actNumber);
  const title = act.title ? `Act ${roman}: ${act.title}` : `Act ${roman}`;

  function handleToggle() {
    if (expanded) {
      onCollapse();
    } else {
      onExpand();
    }
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "border-2 transition-colors",
        "border-[var(--foreground-muted)]/30 bg-[var(--surface)]",
        "hover:border-[var(--primary)]/50"
      )}
    >
      {/* Header — always visible, click to toggle */}
      <button
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        aria-expanded={expanded}
      >
        <Icon
          name={expanded ? "ui-chevron-down" : "ui-chevron-right"}
          size="xs"
          className="shrink-0 text-[var(--foreground-muted)]"
        />

        <span className={cn(typo.heading, "flex-1 text-[var(--primary)]")}>{title}</span>

        <span className={cn(typo.secondary, "shrink-0 text-[var(--foreground-muted)]")}>
          {act.messageCount} {act.messageCount === 1 ? "msg" : "msgs"}
        </span>
      </button>

      {/* Collapsed summary content */}
      {!expanded && (
        <div className="px-3 pb-3">
          {act.summaryStatus === "pending" && (
            <p className={cn(typo.secondary, "italic text-[var(--foreground-muted)]")}>
              Generating summary...
            </p>
          )}
          {act.summaryStatus === "complete" && act.summary && (
            <p className={cn(typo.body, "text-[var(--foreground-muted)]")}>{act.summary}</p>
          )}
          {act.summaryStatus === "failed" && (
            <p className={cn(typo.secondary, "italic text-[var(--foreground-muted)]")}>
              Summary unavailable
            </p>
          )}

          {/* Key events as tags */}
          {act.keyEvents && act.keyEvents.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {act.keyEvents.map((event, i) => (
                <span
                  key={i}
                  className={cn(
                    typo.label,
                    "border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-1.5 py-0.5 text-[var(--accent)]"
                  )}
                >
                  {event}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-[var(--foreground-muted)]/20 px-3 py-3">
          {loading && (
            <p className={cn(typo.secondary, "animate-pulse text-[var(--foreground-muted)]")}>
              Loading act history...
            </p>
          )}
          {!loading && messages && renderMessages && <>{renderMessages(messages as UIMessage[])}</>}
          {!loading && (!messages || messages.length === 0) && (
            <p className={cn(typo.secondary, "italic text-[var(--foreground-muted)]")}>
              No messages in this act.
            </p>
          )}
        </div>
      )}
    </PixelMotion>
  );
}
