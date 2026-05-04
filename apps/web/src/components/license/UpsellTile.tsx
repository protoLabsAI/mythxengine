"use client";

/**
 * Upsell tile — drop-in replacement that renders where a paid feature
 * would have been when the user is in demo mode.
 *
 * Pattern (from docs/license-system-spec.md §6):
 *
 *   import { useLicense, isPaid } from "@/hooks/useLicense";
 *   import { UpsellTile } from "@/components/license/UpsellTile";
 *
 *   function GenerateWorldButton() {
 *     const license = useLicense();
 *     if (!isPaid(license)) {
 *       return <UpsellTile gate="generate_new_world" />;
 *     }
 *     return <PixelButton onClick={start}>Generate World</PixelButton>;
 *   }
 *
 * Each gate has its own copy + microcopy keyed by `gate` so the tile
 * speaks to the specific feature the user just bumped into. The gate
 * IDs match the §6 inventory so marketing-copy can mirror them 1:1.
 *
 * Two flavors:
 *   - <UpsellTile> — block-shaped tile, replaces the gated affordance.
 *   - <UpsellModal> — opens on top, used for one-shot interactions
 *     (export, import, generate) where there's no persistent UI to
 *     replace.
 */

import { useState } from "react";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { LicenseActivationModal } from "./LicenseActivationModal";
import { cn } from "@/lib/utils";

/**
 * Gate IDs — must match the §6 inventory in docs/license-system-spec.md.
 * Each ID maps to a copy block in `GATE_COPY` below.
 */
export type GateId =
  | "multiplayer"
  | "export_world_pack"
  | "import_world_pack"
  | "generate_new_world"
  | "edit_world_content"
  | "image_generation"
  | "second_session_in_bundled_world"
  | "fifth_demo_session_total";

interface GateCopy {
  /** Pixel-font heading shown in the tile + modal. */
  title: string;
  /** One-sentence body copy explaining what the gate is. */
  body: string;
  /** Optional Icon name from the glyphkit set. */
  icon?: string;
}

const GATE_COPY: Record<GateId, GateCopy> = {
  multiplayer: {
    title: "Multiplayer is paid",
    body: "Spin up a session with your party — buy the lifetime license to host or join lobbies.",
    icon: "ui-users",
  },
  export_world_pack: {
    title: "Export is paid",
    body: "Take your world with you — bundle every NPC, location, and lead into a portable pack.",
    icon: "ui-download",
  },
  import_world_pack: {
    title: "Import is paid",
    body: "Drop in a world pack from a friend or your archive — paid licenses can read any pack.",
    icon: "ui-upload",
  },
  generate_new_world: {
    title: "World generation is paid",
    body: "Spin up a fresh world with your own seed — paid licenses unlock unlimited generation.",
    icon: "ui-sparkles",
  },
  edit_world_content: {
    title: "World editing is paid",
    body: "Demo plays the four bundled worlds as sourcebooks. Buy the lifetime license to edit, add, or delete content.",
    icon: "ui-edit",
  },
  image_generation: {
    title: "Image generation is paid",
    body: "Generate scenes, portraits, and item art with your own image-gen backend — paid only.",
    icon: "ui-image",
  },
  second_session_in_bundled_world: {
    title: "One demo session per starter world",
    body: "You've already played this bundled world once. Buy the lifetime license to keep going — or try a different starter.",
    icon: "ui-clock",
  },
  fifth_demo_session_total: {
    title: "Demo limit reached",
    body: "You've played all four starter worlds. The full version unlocks unlimited play across the whole bundle.",
    icon: "ui-clock",
  },
};

const PRICING_URL = "https://mythxengine.com/pricing";

// ─── inline tile ────────────────────────────────────────────────────────────

export interface UpsellTileProps {
  gate: GateId;
  /** Optional override for the title (rare — usually the gate's default is right). */
  title?: string;
  /** Optional override for the body (rare). */
  body?: string;
  /** Extra classes on the outer element. */
  className?: string;
  /**
   * Compact mode — single-line layout with the buy button inline.
   * Use when the tile replaces a single button (vs a card-shaped CTA).
   */
  compact?: boolean;
}

/**
 * Inline upsell. Renders a glyphkit-styled card with the gate's copy,
 * a "Buy lifetime" button that opens the pricing page in the system
 * browser (Tauri opens externally; web opens new tab), and a smaller
 * "Already have a license?" link that opens the activation modal.
 */
export function UpsellTile({ gate, title, body, className, compact }: UpsellTileProps) {
  const copy = GATE_COPY[gate];
  const [modalOpen, setModalOpen] = useState(false);

  if (compact) {
    return (
      <>
        <div
          className={cn(
            "inline-flex items-center gap-2 px-3 py-1.5",
            "border-2 border-[var(--accent)]/40 bg-[var(--surface-elevated)]",
            "rounded-none",
            className
          )}
          data-gate={gate}
        >
          {copy.icon && <Icon name={copy.icon} size="xs" className="text-[var(--accent)]" />}
          <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground)]">
            {title ?? copy.title}
          </span>
          <BuyButton compact />
          <ActivateLink onClick={() => setModalOpen(true)} />
        </div>
        <LicenseActivationModal open={modalOpen} onClose={() => setModalOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div
        className={cn(
          "border-2 border-[var(--accent)]/40 bg-[var(--surface-elevated)]",
          "p-4 rounded-none",
          className
        )}
        data-gate={gate}
      >
        <div className="flex items-start gap-3">
          {copy.icon && (
            <div
              className={cn(
                "flex-shrink-0 w-8 h-8 flex items-center justify-center",
                "border-2 border-[var(--accent)]/30 bg-[var(--primary)]/10"
              )}
            >
              <Icon name={copy.icon} size="sm" className="text-[var(--accent)]" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h3
              className={cn(
                "font-pixel text-[length:var(--typo-heading)]",
                "uppercase tracking-wider text-[var(--accent)] mb-1"
              )}
            >
              {title ?? copy.title}
            </h3>
            <p
              className={cn(
                "text-[length:var(--typo-body)] leading-relaxed",
                "text-[var(--foreground-secondary)]"
              )}
            >
              {body ?? copy.body}
            </p>
          </div>
        </div>

        <div
          className={cn(
            "mt-4 pt-3 border-t border-[var(--accent)]/20",
            "flex items-center justify-between gap-3"
          )}
        >
          <ActivateLink onClick={() => setModalOpen(true)} />
          <BuyButton />
        </div>
      </div>

      <LicenseActivationModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}

// ─── shared sub-components ──────────────────────────────────────────────────

function BuyButton({ compact }: { compact?: boolean }) {
  return (
    <PixelButton
      variant="pixel"
      onClick={() => void openPricingPage()}
      className={cn(
        "font-pixel text-[length:var(--typo-body)]",
        compact ? "px-3 py-1" : "px-4 py-1.5"
      )}
    >
      Buy lifetime · $19
    </PixelButton>
  );
}

function ActivateLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "font-pixel text-[length:var(--typo-secondary)] uppercase tracking-wider",
        "text-[var(--foreground-muted)] hover:text-[var(--accent)]",
        "underline underline-offset-2 transition-none"
      )}
    >
      Already bought? Activate
    </button>
  );
}

/**
 * Opens the pricing page. In Tauri we'd want to open in the system
 * browser (via `@tauri-apps/api/shell`'s `open()`) so the user lands
 * in their normal browser session for purchase. Falls back to a new
 * tab on the web — and also if the Tauri shell invoke rejects (e.g.
 * the plugin isn't registered yet, which is the current state).
 * Detection is duck-typed to avoid a hard Tauri import in this
 * component (keeps it Storybook-renderable).
 */
async function openPricingPage(): Promise<void> {
  const tauriWindow = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: (cmd: string, args: unknown) => Promise<unknown> };
  };
  if (tauriWindow.__TAURI_INTERNALS__?.invoke) {
    try {
      await tauriWindow.__TAURI_INTERNALS__.invoke("plugin:shell|open", {
        path: PRICING_URL,
      });
      return;
    } catch {
      // Shell plugin not registered, or invoke threw for any other
      // reason. Fall through to the web path so the user still gets
      // somewhere instead of getting a silently-dead button.
    }
  }
  window.open(PRICING_URL, "_blank", "noopener,noreferrer");
}

export default UpsellTile;
