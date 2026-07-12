/**
 * Toast system — `ToastProvider` + `useToast` + `Toaster` viewport.
 *
 * A FIFO queue over the `PixelToast` visuals: at most `maxVisible` toasts
 * render at once, the rest wait their turn. Variants ride the theme status
 * tokens (info/success/warning/error/loading); each toast auto-dismisses
 * after its `duration` unless it's a `loading` toast (persistent until
 * updated/dismissed) or the viewport is hovered/focused (pause-on-hover).
 * Reduced-motion is handled by PixelToast itself (no slide, opacity only).
 *
 * @example
 * // app root
 * <ToastProvider maxVisible={3}>
 *   <App />
 *   <Toaster placement="bottom-right" />
 * </ToastProvider>
 *
 * // anywhere below the provider
 * const { toast, update, dismiss } = useToast();
 * const id = toast({ title: "SAVING…", variant: "loading" });
 * update(id, { title: "SAVED", variant: "success", duration: 3000 });
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { PixelToast, type PixelToastVariant } from "./PixelToast.js";

export type ToastVariant = PixelToastVariant;

export interface ToastOptions {
  /** Stable id — passing an existing id replaces that toast in place. */
  id?: string;
  /** Title line (pixel font). */
  title: string;
  /** Body copy. */
  message?: string;
  /** Status variant. Default "info". */
  variant?: ToastVariant;
  /**
   * Auto-dismiss delay in ms. Defaults to the provider `duration`
   * (5000ms). `loading` toasts persist by default; `Infinity` or `0`
   * disables auto-dismiss explicitly.
   */
  duration?: number;
  /** Action button label (renders when `onAction` is set). */
  actionLabel?: string;
  /** Primary action handler — the toast dismisses after it runs. */
  onAction?: () => void;
  /** Render a dismiss button. Default true. */
  dismissible?: boolean;
  /** Called when the toast leaves (timeout, dismiss, or action). */
  onDismiss?: () => void;
}

export interface ToastRecord extends Omit<ToastOptions, "id" | "variant" | "duration"> {
  id: string;
  variant: ToastVariant;
  /** Resolved auto-dismiss delay; `Infinity` means persistent. */
  duration: number;
  /**
   * Whether `duration` came from the creator (explicit) rather than the
   * variant/provider default. Explicit durations survive `update()`
   * variant patches; variant-derived ones re-resolve on variant change.
   */
  durationExplicit: boolean;
}

export interface ToastContextValue {
  /** Enqueue a toast (or replace one by `id`). Returns the toast id. */
  toast: (options: ToastOptions) => string;
  /** Patch a queued/visible toast in place (e.g. loading → success). */
  update: (id: string, patch: Partial<Omit<ToastOptions, "id">>) => void;
  /** Remove a toast by id. */
  dismiss: (id: string) => void;
  /** Clear the whole queue. */
  dismissAll: () => void;
  /** The current queue, FIFO — first `maxVisible` entries are on screen. */
  toasts: readonly ToastRecord[];
  /** Maximum simultaneously visible toasts. */
  maxVisible: number;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

export interface ToastProviderProps {
  children?: React.ReactNode;
  /** Maximum simultaneously visible toasts; the rest queue FIFO. Default 3. */
  maxVisible?: number;
  /** Default auto-dismiss delay in ms. Default 5000. */
  duration?: number;
}

let toastIdCounter = 0;

function resolveDuration(
  options: Pick<ToastOptions, "variant" | "duration">,
  fallback: number
): number {
  if (options.duration !== undefined) {
    return options.duration <= 0 ? Infinity : options.duration;
  }
  // Loading toasts persist until updated or dismissed.
  return options.variant === "loading" ? Infinity : fallback;
}

export function ToastProvider({
  children,
  maxVisible = 3,
  duration: defaultDuration = 5000,
}: ToastProviderProps) {
  const [toasts, setToasts] = React.useState<ToastRecord[]>([]);

  // Side effects (onDismiss) must stay out of state updaters — React may
  // invoke updaters twice (StrictMode). Track the live queue in a ref.
  const toastsRef = React.useRef<ToastRecord[]>(toasts);
  toastsRef.current = toasts;

  const dismiss = React.useCallback((id: string) => {
    const record = toastsRef.current.find((t) => t.id === id);
    if (!record) return;
    record.onDismiss?.();
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissAll = React.useCallback(() => {
    toastsRef.current.forEach((t) => t.onDismiss?.());
    setToasts([]);
  }, []);

  const toast = React.useCallback(
    (options: ToastOptions): string => {
      const id = options.id ?? `glyphkit-toast-${++toastIdCounter}`;
      const record: ToastRecord = {
        ...options,
        id,
        variant: options.variant ?? "info",
        duration: resolveDuration(options, defaultDuration),
        durationExplicit: options.duration !== undefined,
      };
      setToasts((prev) => {
        const existing = prev.findIndex((t) => t.id === id);
        if (existing !== -1) {
          const next = [...prev];
          next[existing] = record;
          return next;
        }
        return [...prev, record];
      });
      return id;
    },
    [defaultDuration]
  );

  const update = React.useCallback(
    (id: string, patch: Partial<Omit<ToastOptions, "id">>) => {
      setToasts((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const merged = { ...t, ...patch };
          const variant = merged.variant ?? "info";
          // Duration resolution on patch:
          //   - patch carries a duration → explicit, use it;
          //   - variant changed and the OLD duration was variant-derived →
          //     re-resolve from the new variant (loading → success picks up
          //     the timed default);
          //   - otherwise keep the current duration. A creator-passed
          //     duration must never be clobbered by a variant-only patch.
          let duration = t.duration;
          let durationExplicit = t.durationExplicit;
          if (patch.duration !== undefined) {
            duration = resolveDuration({ variant, duration: patch.duration }, defaultDuration);
            durationExplicit = true;
          } else if (patch.variant !== undefined && !t.durationExplicit) {
            duration = resolveDuration({ variant }, defaultDuration);
          }
          return { ...merged, variant, duration, durationExplicit };
        })
      );
    },
    [defaultDuration]
  );

  const value = React.useMemo<ToastContextValue>(
    () => ({ toast, update, dismiss, dismissAll, toasts, maxVisible }),
    [toast, update, dismiss, dismissAll, toasts, maxVisible]
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

/** Access the toast queue. Must be rendered below a `ToastProvider`. */
export function useToast(): ToastContextValue {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a <ToastProvider>");
  }
  return context;
}

/**
 * Per-toast auto-dismiss timer. Pause-aware: when `paused` flips on, the
 * remaining time is banked and the countdown resumes from there.
 */
function ToastTimer({
  duration,
  paused,
  onExpire,
}: {
  duration: number;
  paused: boolean;
  onExpire: () => void;
}) {
  const remainingRef = React.useRef(duration);
  const onExpireRef = React.useRef(onExpire);
  onExpireRef.current = onExpire;

  React.useEffect(() => {
    remainingRef.current = duration;
  }, [duration]);

  React.useEffect(() => {
    if (paused || !Number.isFinite(duration)) return;
    const startedAt = Date.now();
    const id = setTimeout(() => onExpireRef.current(), remainingRef.current);
    return () => {
      clearTimeout(id);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt));
    };
  }, [paused, duration]);

  return null;
}

export type ToasterPlacement = "bottom-right" | "bottom-left" | "top-right" | "top-left";

const placementClass: Record<ToasterPlacement, string> = {
  "bottom-right": "bottom-6 right-6 flex-col",
  "bottom-left": "bottom-6 left-6 flex-col",
  "top-right": "top-6 right-6 flex-col",
  "top-left": "top-6 left-6 flex-col",
};

export interface ToasterProps {
  /** Viewport corner. Default "bottom-right". */
  placement?: ToasterPlacement;
  className?: string;
}

/**
 * Toaster — the fixed viewport that renders the visible slice of the
 * toast queue. Mount once (typically next to your app root, inside the
 * `ToastProvider`). Hovering or focusing the viewport pauses every
 * visible toast's countdown.
 */
export function Toaster({ placement = "bottom-right", className }: ToasterProps) {
  const { toasts, dismiss, maxVisible } = useToast();
  const [paused, setPaused] = React.useState(false);

  const visible = toasts.slice(0, Math.max(1, maxVisible));
  if (visible.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      className={cn(
        "fixed z-[9999] flex w-[352px] max-w-[calc(100vw-2rem)] gap-2 pointer-events-none",
        placementClass[placement],
        className
      )}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      {visible.map((record) => (
        <React.Fragment key={record.id}>
          <ToastTimer
            duration={record.duration}
            paused={paused}
            onExpire={() => dismiss(record.id)}
          />
          <PixelToast
            open
            inline
            variant={record.variant}
            title={record.title}
            message={record.message}
            loading={record.variant === "loading"}
            actionLabel={record.actionLabel}
            onAction={
              record.onAction
                ? () => {
                    record.onAction?.();
                    dismiss(record.id);
                  }
                : undefined
            }
            onDismiss={record.dismissible === false ? undefined : () => dismiss(record.id)}
          />
        </React.Fragment>
      ))}
    </div>
  );
}
