"use client";

/**
 * License activation modal — glyphkit-themed.
 *
 * Three entry paths converge here:
 *   1. "Activate" link from the demo upsell tile.
 *   2. URL-scheme handler (mythxengine://activate?token=...) pre-fills
 *      the textarea + auto-submits — see useEffect on initialToken.
 *   3. First-run wizard for fresh installs without a stored token.
 *
 * Verifies via the kit (Ed25519 + CBOR), persists to OS keychain
 * (eventually) / localStorage (today) on success, surfaces the
 * `LicenseError.code` verbatim on failure so support tickets are
 * debuggable without screenshot guesswork.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@mythxengine/glyphkit";
import { LicenseError } from "@mythxengine/license-kit";
import { activateLicense } from "@/hooks/useLicense";
import { cn } from "@/lib/utils";

export interface LicenseActivationModalProps {
  /** Whether the modal is open. */
  open: boolean;
  /** Called when the user dismisses without activating. */
  onClose: () => void;
  /** Called after a successful activation, with the resolved status. */
  onActivated?: (info: ActivatedInfo) => void;
  /**
   * Pre-fill the input with this token. The URL-scheme handler passes
   * the value here + opens the modal in the same render — the effect
   * below auto-submits when it lands so the user doesn't have to click.
   */
  initialToken?: string;
  /**
   * When true, "No thanks / Try the demo" is shown as the secondary
   * action. Use for first-run; hide for upsell-driven activation
   * where there's no demo path to fall back to from this surface.
   */
  showDemoEscape?: boolean;
}

export interface ActivatedInfo {
  licenseId: string;
  updatesUntil: string;
}

type Status =
  | { kind: "idle" }
  | { kind: "verifying" }
  | { kind: "success"; info: ActivatedInfo }
  | { kind: "error"; message: string; code?: string };

export function LicenseActivationModal({
  open,
  onClose,
  onActivated,
  initialToken,
  showDemoEscape = false,
}: LicenseActivationModalProps) {
  const [token, setToken] = useState(initialToken ?? "");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Focus the input on open (but not when initialToken is present —
  // the auto-submit path takes over and the dialog's default initial
  // focus applies). Dialog's focus trap moves focus here on open and
  // returns it to the opener on close.
  const initialFocusRef = initialToken ? undefined : inputRef;

  // Reset state when reopened so a previous error doesn't linger.
  // Always clear the token field too — the prior path (only setting
  // when initialToken is defined) re-exposed whatever was pasted or
  // deep-linked last time, which is both surprising UX and a small
  // privacy leak (someone reopening the modal sees a stranger's token
  // if they're on a shared machine).
  useEffect(() => {
    if (open) {
      setStatus({ kind: "idle" });
      setToken(initialToken ?? "");
    }
  }, [open, initialToken]);

  // Accepts an explicit token override so the URL-scheme auto-submit
  // path doesn't depend on `token` state being committed yet (setState
  // is async; the auto-submit useEffect can race the setToken call in
  // the reset effect). Default falls back to the React state for the
  // user-clicked-Activate path.
  const submit = useCallback(
    async (override?: string) => {
      const trimmed = (override ?? token).trim();
      if (!trimmed) {
        setStatus({
          kind: "error",
          message: "Paste your license token first.",
        });
        return;
      }
      setStatus({ kind: "verifying" });
      let activated: ActivatedInfo | null = null;
      try {
        const next = await activateLicense(trimmed);
        const info: ActivatedInfo = {
          licenseId: next.id ?? "",
          updatesUntil: next.updatesUntil ?? "",
        };
        setStatus({ kind: "success", info });
        activated = info;
      } catch (err) {
        if (err instanceof LicenseError) {
          setStatus({
            kind: "error",
            code: err.code,
            message: humanizeLicenseError(err.code),
          });
        } else {
          setStatus({
            kind: "error",
            message: err instanceof Error ? err.message : "Activation failed.",
          });
        }
      }
      // Notify the parent outside the activation try/catch: the license
      // is already activated, so a throw from the parent's callback must
      // not be reported as "Activation failed." It's logged instead of
      // rethrown because every caller fires `submit` with `void`, where a
      // rethrow would only become an unhandled rejection.
      if (activated) {
        try {
          onActivated?.(activated);
        } catch (callbackErr) {
          console.error("LicenseActivationModal: onActivated threw", callbackErr);
        }
      }
    },
    [token, onActivated]
  );

  // URL-scheme deep-link auto-submit: if the modal opens with a
  // pre-filled token from email, attempt activation immediately so
  // the user doesn't have to click. Pass `initialToken` directly to
  // `submit()` rather than relying on the `token` state — the reset
  // effect's `setToken(initialToken)` call hasn't necessarily
  // committed by the time this effect runs in the same render.
  useEffect(() => {
    if (open && initialToken && status.kind === "idle") {
      void submit(initialToken);
    }
  }, [open, initialToken, status.kind, submit]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-label="Activate license"
      motion="scale"
      size="md"
      variant="primary"
      initialFocusRef={initialFocusRef}
    >
      <DialogHeader>
        <DialogTitle
          className={cn(
            "text-[length:var(--typo-heading)]",
            "uppercase tracking-wider text-[var(--accent)]"
          )}
        >
          Activate License
        </DialogTitle>
      </DialogHeader>

      {/* Body */}
      <DialogBody className="space-y-3">
        {status.kind === "success" ? (
          <SuccessPanel info={status.info} onClose={onClose} />
        ) : (
          <>
            <p className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-relaxed">
              Paste the license token from your purchase email below.
            </p>

            <textarea
              ref={inputRef}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              disabled={status.kind === "verifying"}
              placeholder="v1.…"
              rows={3}
              className={cn(
                "w-full font-pixel text-[10px]",
                "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
                "text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]/50",
                "p-2 resize-none rounded-none",
                "focus:outline-none focus:border-[var(--accent)]",
                "disabled:opacity-60"
              )}
              aria-label="License token"
              aria-invalid={status.kind === "error"}
              aria-describedby={status.kind === "error" ? "license-error" : undefined}
            />

            {status.kind === "error" && (
              <div
                id="license-error"
                role="alert"
                className={cn(
                  "px-3 py-2 border-2",
                  "border-[var(--destructive)]/50 bg-[var(--destructive)]/10",
                  "text-[length:var(--typo-body)] text-[var(--destructive)]"
                )}
              >
                <div className="font-pixel uppercase tracking-wider text-[8px] mb-1">
                  {status.code ? `Error · ${status.code}` : "Error"}
                </div>
                <div>{status.message}</div>
              </div>
            )}
          </>
        )}
      </DialogBody>

      {/* Footer */}
      {status.kind !== "success" && (
        <DialogFooter>
          {showDemoEscape && (
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={status.kind === "verifying"}
              className="px-3 py-1.5 font-pixel"
            >
              Try the demo
            </Button>
          )}
          {!showDemoEscape && (
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={status.kind === "verifying"}
              className="px-3 py-1.5 font-pixel"
            >
              Cancel
            </Button>
          )}
          <Button
            variant="pixel"
            onClick={() => void submit()}
            disabled={status.kind === "verifying"}
            className="px-4 py-1.5 font-pixel"
          >
            {status.kind === "verifying" ? "Verifying…" : "Activate"}
          </Button>
        </DialogFooter>
      )}
    </Dialog>
  );
}

// ─── helpers ────────────────────────────────────────────────────────────────

function humanizeLicenseError(code: LicenseError["code"]): string {
  switch (code) {
    case "UNSUPPORTED_VERSION":
      return "This license is from a newer version of the app than what's installed. Update first, then try again.";
    case "MALFORMED":
      return "The token doesn't look quite right. Make sure you copied the whole line, including the `v1.` prefix.";
    case "BAD_SIGNATURE":
      return "We couldn't verify this token. Double-check you pasted the right one — or contact support if it keeps rejecting.";
    case "BAD_PAYLOAD":
      return "The token is signed but doesn't carry the fields we need. Reach out to support so we can re-issue.";
  }
}

// ─── success panel ──────────────────────────────────────────────────────────

function SuccessPanel({ info, onClose }: { info: ActivatedInfo; onClose: () => void }) {
  const dateLabel = info.updatesUntil
    ? new Date(info.updatesUntil).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "px-3 py-3 border-2",
          "border-[var(--success)]/50 bg-[var(--success)]/10",
          "text-[var(--foreground)]"
        )}
      >
        <div
          className={cn(
            "font-pixel uppercase tracking-wider text-[10px] mb-1",
            "text-[var(--success)]"
          )}
        >
          ✦ Activated
        </div>
        <p className="text-[length:var(--typo-body)] leading-relaxed">
          Lifetime license active.
          {dateLabel && (
            <>
              {" "}
              Updates included until <span className="font-pixel">{dateLabel}</span>.
            </>
          )}
        </p>
      </div>
      <div className="flex justify-end">
        <Button variant="pixel" onClick={onClose} className="px-4 py-1.5 font-pixel">
          Continue
        </Button>
      </div>
    </div>
  );
}

export default LicenseActivationModal;
