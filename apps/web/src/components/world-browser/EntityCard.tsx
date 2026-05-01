"use client";

import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";

export interface EntityCardProps {
  entity: Record<string, unknown>;
  entityType: string;
  isSelected: boolean;
  onClick: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/**
 * Compact badge for secondary info
 */
function Badge({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <span
      className={cn(
        "text-[8px] font-pixel px-1.5 py-0.5 rounded-none border border-current/30 uppercase",
        color ?? "text-(--foreground-muted) bg-(--surface-elevated)"
      )}
    >
      {children}
    </span>
  );
}

/**
 * Extract type-specific secondary info from an entity
 */
function getSecondaryInfo(entity: Record<string, unknown>, entityType: string): React.ReactNode {
  switch (entityType) {
    case "archetypes": {
      const playstyle = entity.playstyle as string | undefined;
      const hp = entity.hp as number | undefined;
      return (
        <div className="flex items-center gap-2 flex-wrap">
          {playstyle && <Badge>{playstyle}</Badge>}
          {hp != null && <Badge color="text-(--success) bg-(--success)/10">HP {hp}</Badge>}
        </div>
      );
    }
    case "monsters": {
      const threat = entity.threatLevel as string | undefined;
      const hp = entity.hp as number | undefined;
      return (
        <div className="flex items-center gap-2 flex-wrap">
          {threat && <Badge color="text-(--destructive) bg-(--destructive)/10">{threat}</Badge>}
          {hp != null && <Badge color="text-(--success) bg-(--success)/10">HP {hp}</Badge>}
        </div>
      );
    }
    case "locations": {
      const locType = entity.type as string | undefined;
      return locType ? (
        <div className="flex items-center gap-2">
          <Badge color="text-(--info) bg-(--info)/10">{locType}</Badge>
        </div>
      ) : null;
    }
    case "npcs": {
      const attitude = entity.attitude as string | undefined;
      const personality = entity.personality as string | undefined;
      return (
        <div className="flex flex-col gap-1">
          {attitude && <Badge color="text-(--warning) bg-(--warning)/10">{attitude}</Badge>}
          {personality && (
            <span className="text-[9px] text-(--foreground-muted) line-clamp-1">
              {typeof personality === "string"
                ? personality
                : (personality as string[] | undefined)?.join(", ")}
            </span>
          )}
        </div>
      );
    }
    case "items": {
      const kind = entity.kind as string | undefined;
      return kind ? (
        <div className="flex items-center gap-2">
          <Badge color="text-(--accent) bg-(--accent)/10">{kind}</Badge>
        </div>
      ) : null;
    }
    case "encounters": {
      const encType = entity.type as string | undefined;
      return encType ? (
        <div className="flex items-center gap-2">
          <Badge color="text-(--primary) bg-(--primary)/10">{encType}</Badge>
        </div>
      ) : null;
    }
    default:
      return null;
  }
}

/**
 * EntityCard - Compact card for displaying any world pack entity
 */
export function EntityCard({
  entity,
  entityType,
  isSelected,
  onClick,
  onEdit,
  onDelete,
}: EntityCardProps) {
  const name = (entity.name as string) ?? (entity.id as string) ?? "Unknown";
  const description =
    (entity.tagline as string) ??
    (entity.description as string) ??
    (entity.briefDescription as string) ??
    "";

  const secondaryInfo = getSecondaryInfo(entity, entityType);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        pixelSurface,
        "rounded-none p-3 cursor-pointer relative group",
        "hover:border-(--primary)/50 transition-none",
        isSelected && "border-(--primary) bg-(--primary)/5"
      )}
    >
      {/* Action buttons */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="p-1 hover:bg-(--primary)/20 rounded-none"
          title="Edit"
        >
          <Icon name="ui-pen" size="xs" className="text-(--foreground-muted)" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="p-1 hover:bg-(--destructive)/20 rounded-none"
          title="Delete"
        >
          <Icon name="ui-x" size="xs" className="text-(--destructive)" />
        </button>
      </div>

      {/* Name */}
      <h4 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) pr-12 truncate">
        {name}
      </h4>

      {/* Description */}
      {description && (
        <p className="text-[10px] text-(--foreground-muted) mt-1 line-clamp-2">{description}</p>
      )}

      {/* Type-specific info */}
      {secondaryInfo && <div className="mt-2">{secondaryInfo}</div>}
    </div>
  );
}

export default EntityCard;
