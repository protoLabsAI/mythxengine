"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useEntityImageEdit } from "./EntityImageEditContext";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SourcebookPageProps {
  /** Page body content */
  children: React.ReactNode;
  /** Enable two-column text layout */
  twoColumn?: boolean;
  className?: string;
}

export interface DropCapProps {
  /** Paragraph text content */
  children: string;
  className?: string;
}

export interface StatEntry {
  label: string;
  value: string | number;
}

export interface StatBlockProps {
  /** Optional heading above the stat block */
  title?: string;
  entries: StatEntry[];
  className?: string;
}

export interface GmOnlyProps {
  /** Label shown in the section header (default: "GM Only") */
  label?: string;
  children: React.ReactNode;
  className?: string;
}

export type ImageSlotPosition = "left" | "right" | "center" | "full";

export interface ImageSlotProps {
  /** Image source URL — renders a placeholder when omitted */
  src?: string;
  alt?: string;
  position?: ImageSlotPosition;
  /** Optional caption displayed below the image */
  caption?: string;
  className?: string;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

/**
 * DropCap — Renders an opening paragraph with a decorative enlarged first letter.
 * Pass the full text as a string child; the component splits off the first character.
 */
function DropCap({ children, className }: DropCapProps) {
  if (!children) return null;

  const firstChar = children.charAt(0);
  const rest = children.slice(1);

  return (
    <p
      className={cn(
        "text-[length:var(--typo-body)] text-(--foreground) leading-relaxed",
        className
      )}
    >
      <span
        className={cn(
          "float-left font-pixel leading-none mr-1",
          // Large drop cap — roughly 3 lines tall
          "text-[2.8em] text-(--accent) select-none"
        )}
        aria-hidden="true"
      >
        {firstChar}
      </span>
      <span aria-label={children}>{rest}</span>
    </p>
  );
}

/**
 * StatBlock — A bordered key-value table used for character stats, monster traits, etc.
 */
function StatBlock({ title, entries, className }: StatBlockProps) {
  return (
    <div
      className={cn(
        // Parchment-warm border box — two-pixel solid border in accent (gold) colour
        "border-2 border-(--accent)/60 bg-(--accent)/5",
        "p-3 my-3",
        className
      )}
    >
      {title && (
        <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
          {title}
        </p>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {entries.map(({ label, value }) => (
          <div key={label} className="contents">
            <dt className="font-pixel text-[length:var(--typo-label)] uppercase text-(--foreground-muted) whitespace-nowrap">
              {label}
            </dt>
            <dd className="text-[length:var(--typo-body)] text-(--foreground)">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * GmOnly — A section visible only to the GM; styled with a dashed border and
 * tinted background to distinguish it from player-facing content.
 */
function GmOnly({ label = "GM Only", children, className }: GmOnlyProps) {
  return (
    <div
      className={cn(
        // Dashed border + red/warning tint to distinguish from main content
        "border-2 border-dashed border-(--error)/40 bg-(--error)/5",
        "p-3 my-3",
        className
      )}
    >
      {/* Section label */}
      <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--error) tracking-widest mb-2">
        ⚠ {label}
      </p>
      <div className="text-[length:var(--typo-body)] text-(--foreground-secondary)">{children}</div>
    </div>
  );
}

/**
 * ImageSlot — A positioned image container for entity artwork.
 * Renders a placeholder frame when no src is provided.
 *
 * When wrapped in an `EntityImageEditProvider` (eg. the WorldBrowser
 * editor surface) the slot becomes click-to-edit: a hover overlay
 * appears with an "Edit" affordance, click/Enter opens the modal.
 * Without the provider (storybook, session play) it stays static.
 */
function ImageSlot({ src, alt = "", position = "center", caption, className }: ImageSlotProps) {
  const positionClasses: Record<ImageSlotPosition, string> = {
    left: "float-left mr-4 mb-2 w-36",
    right: "float-right ml-4 mb-2 w-36",
    center: "mx-auto my-3 w-48",
    full: "w-full my-3",
  };

  const openEditModal = useEntityImageEdit();
  const editable = openEditModal !== null;

  return (
    <figure
      className={cn(
        positionClasses[position],
        // Clear floats for center/full layouts
        (position === "center" || position === "full") && "block",
        className
      )}
    >
      <div
        // When editable, the well becomes a button-flavored target
        // (cursor-pointer, role=button, keyboard-accessible). When
        // not editable, it stays a plain div so screen readers don't
        // announce a non-interactive control.
        {...(editable
          ? {
              role: "button" as const,
              tabIndex: 0,
              "aria-label": `Edit image${alt ? ` — ${alt}` : ""}`,
              onClick: openEditModal,
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openEditModal();
                }
              },
            }
          : {})}
        className={cn(
          "border-2 border-(--accent)/50 bg-(--surface-elevated)",
          // Maintain aspect ratio — images are typically portrait for entities
          position === "full" ? "aspect-video" : "aspect-[3/4]",
          "overflow-hidden relative group",
          editable &&
            "cursor-pointer hover:border-(--primary) focus-visible:outline-none focus-visible:border-(--primary)"
        )}
      >
        {src ? (
          <img src={src} alt={alt} className="w-full h-full object-cover" />
        ) : (
          /* Placeholder when no image is provided */
          <div className="w-full h-full flex flex-col items-center justify-center gap-2">
            <span className="font-pixel text-[length:var(--typo-label)] text-(--foreground-muted)/40 uppercase tracking-wider">
              {editable ? "Click to add" : "No Image"}
            </span>
            {/* Simple pixel decorative cross */}
            <span className="text-(--accent)/20 font-pixel text-[20px]">✦</span>
          </div>
        )}

        {/* Hover overlay — only when editable AND there's an existing
            image (placeholder already shows "Click to add" hint). */}
        {editable && src && (
          <div
            className={cn(
              "absolute inset-0 flex items-center justify-center",
              "bg-(--background)/75 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
              "transition-opacity duration-100 pointer-events-none"
            )}
          >
            <span className="font-pixel text-[length:var(--typo-label)] uppercase tracking-wider text-(--primary)">
              Edit
            </span>
          </div>
        )}
      </div>

      {caption && (
        <figcaption className="mt-1 text-center font-pixel text-[length:var(--typo-secondary)] text-(--foreground-muted) italic">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

// ─── Root component ────────────────────────────────────────────────────────────

/**
 * SourcebookPage — A D&D sourcebook-style page container.
 *
 * Provides:
 * - Parchment-tinted background with a gold pixel border frame
 * - Optional two-column text layout (`twoColumn` prop)
 * - Sub-components for drop caps, stat blocks, GM-only sections, and image slots
 *
 * @example
 * ```tsx
 * <SourcebookPage twoColumn>
 *   <SourcebookPage.ImageSlot src={npc.portrait} position="right" />
 *   <SourcebookPage.DropCap>
 *     Once a feared bounty hunter, Mara now seeks redemption...
 *   </SourcebookPage.DropCap>
 *   <SourcebookPage.StatBlock
 *     title="Combat Stats"
 *     entries={[{ label: "HP", value: 42 }, { label: "AC", value: 15 }]}
 *   />
 *   <SourcebookPage.GmOnly>
 *     Mara is secretly working for the Thieves' Guild.
 *   </SourcebookPage.GmOnly>
 * </SourcebookPage>
 * ```
 */
export function SourcebookPage({ children, twoColumn = false, className }: SourcebookPageProps) {
  return (
    <article
      className={cn(
        // Parchment-tinted background — the secondary surface warmed by the
        // preset's accent, so the cast follows each theme instead of one amber
        "bg-[color-mix(in_srgb,var(--accent)_8%,var(--background-secondary))] text-(--foreground)",
        // Pixel border frame — 4px gold border with hard shadow for depth
        "border-4 border-(--accent)/70",
        // Theme's hard raised shadow (no blurred glow — GlyphKit edges are hard)
        "shadow-[var(--shadow-raised)]",
        // Comfortable interior padding
        "p-6",
        className
      )}
    >
      {/* Inner content area */}
      <div
        className={cn(
          twoColumn
            ? // Two-column mode: CSS multi-column layout
              "columns-2 gap-6"
            : "block"
        )}
      >
        {children}
      </div>
    </article>
  );
}

// Attach sub-components as static properties for ergonomic usage
SourcebookPage.DropCap = DropCap;
SourcebookPage.StatBlock = StatBlock;
SourcebookPage.GmOnly = GmOnly;
SourcebookPage.ImageSlot = ImageSlot;

export default SourcebookPage;
