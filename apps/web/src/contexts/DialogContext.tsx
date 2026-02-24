"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from "react";

// ============================================================================
// Types
// ============================================================================

/**
 * Dialog options for customization
 */
export interface DialogOptions {
  /** Dialog title */
  title?: string;
  /** Size variant */
  size?: "sm" | "md" | "lg" | "xl" | "full";
  /** Whether clicking overlay closes the dialog */
  closeOnOverlay?: boolean;
  /** Whether ESC key closes the dialog */
  closeOnEscape?: boolean;
  /** Optional CSS class for the dialog */
  className?: string;
  /** Priority (higher = shown first) */
  priority?: number;
}

/**
 * Internal dialog state
 */
export interface DialogState {
  id: string;
  content: ReactNode;
  options: DialogOptions;
  resolve: (result: unknown) => void;
  reject: (reason: unknown) => void;
}

/**
 * Context value exposed to consumers
 */
export interface DialogContextValue {
  /** Show a dialog and wait for result */
  show: <T = unknown>(content: ReactNode, options?: DialogOptions) => Promise<T>;
  /** Close the current dialog with an optional result */
  close: (result?: unknown) => void;
  /** Dismiss the current dialog (rejects the promise) */
  dismiss: (reason?: string) => void;
  /** Close a specific dialog by ID */
  closeById: (id: string, result?: unknown) => void;
  /** Current active dialog (top of queue) */
  current: DialogState | null;
  /** All queued dialogs */
  queue: DialogState[];
  /** Whether any dialog is open */
  isOpen: boolean;
}

// ============================================================================
// Context
// ============================================================================

const DialogContext = createContext<DialogContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface DialogProviderProps {
  children: ReactNode;
}

export function DialogProvider({ children }: DialogProviderProps) {
  const [queue, setQueue] = useState<DialogState[]>([]);
  const idCounterRef = useRef(0);

  /**
   * Generate unique dialog ID
   */
  const generateId = useCallback(() => {
    idCounterRef.current++;
    return `dialog-${Date.now()}-${idCounterRef.current}`;
  }, []);

  /**
   * Show a dialog
   */
  const show = useCallback(
    <T = unknown>(content: ReactNode, options: DialogOptions = {}): Promise<T> => {
      return new Promise((resolve, reject) => {
        const dialog: DialogState = {
          id: generateId(),
          content,
          options: {
            size: "md",
            closeOnOverlay: true,
            closeOnEscape: true,
            priority: 0,
            ...options,
          },
          resolve: resolve as (result: unknown) => void,
          reject,
        };

        setQueue((prev) => {
          // Insert based on priority (higher priority = earlier in queue)
          const priority = dialog.options.priority ?? 0;
          const insertIndex = prev.findIndex(
            (d) => (d.options.priority ?? 0) < priority
          );
          if (insertIndex === -1) {
            return [...prev, dialog];
          }
          const newQueue = [...prev];
          newQueue.splice(insertIndex, 0, dialog);
          return newQueue;
        });
      });
    },
    [generateId]
  );

  /**
   * Close the current dialog with a result
   */
  const close = useCallback((result?: unknown) => {
    setQueue((prev) => {
      if (prev.length === 0) return prev;
      const [current, ...rest] = prev;
      current.resolve(result);
      return rest;
    });
  }, []);

  /**
   * Dismiss the current dialog (rejects)
   */
  const dismiss = useCallback((reason: string = "dismissed") => {
    setQueue((prev) => {
      if (prev.length === 0) return prev;
      const [current, ...rest] = prev;
      current.reject(new Error(reason));
      return rest;
    });
  }, []);

  /**
   * Close a specific dialog by ID
   */
  const closeById = useCallback((id: string, result?: unknown) => {
    setQueue((prev) => {
      const index = prev.findIndex((d) => d.id === id);
      if (index === -1) return prev;

      const dialog = prev[index];
      dialog.resolve(result);

      const newQueue = [...prev];
      newQueue.splice(index, 1);
      return newQueue;
    });
  }, []);

  const current = queue[0] ?? null;

  const value: DialogContextValue = {
    show,
    close,
    dismiss,
    closeById,
    current,
    queue,
    isOpen: queue.length > 0,
  };

  return (
    <DialogContext.Provider value={value}>{children}</DialogContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook to access dialog context
 * @throws if used outside of DialogProvider
 */
export function useDialog(): DialogContextValue {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error("useDialog must be used within a DialogProvider");
  }
  return context;
}

// ============================================================================
// Utility Hooks
// ============================================================================

/**
 * Hook to show a confirmation dialog
 */
export function useConfirm() {
  const { show } = useDialog();

  return useCallback(
    async (
      message: string,
      options?: { title?: string; confirmText?: string; cancelText?: string }
    ): Promise<boolean> => {
      try {
        const result = await show<boolean>(
          <ConfirmDialogContent
            message={message}
            confirmText={options?.confirmText}
            cancelText={options?.cancelText}
          />,
          {
            title: options?.title ?? "Confirm",
            size: "sm",
            closeOnOverlay: false,
          }
        );
        return result ?? false;
      } catch {
        return false;
      }
    },
    [show]
  );
}

/**
 * Hook to show an alert dialog
 */
export function useAlert() {
  const { show, close } = useDialog();

  return useCallback(
    async (message: string, options?: { title?: string }): Promise<void> => {
      await show(
        <div className="text-center">
          <p className="mb-4">{message}</p>
          <button
            className="px-4 py-2 bg-primary text-white rounded hover:bg-primary/90"
            onClick={() => close()}
          >
            OK
          </button>
        </div>,
        {
          title: options?.title ?? "Alert",
          size: "sm",
        }
      );
    },
    [show, close]
  );
}

// ============================================================================
// Built-in Dialog Content Components
// ============================================================================

interface ConfirmDialogContentProps {
  message: string;
  confirmText?: string;
  cancelText?: string;
}

function ConfirmDialogContent({
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
}: ConfirmDialogContentProps) {
  const { close, dismiss } = useDialog();

  return (
    <div className="text-center">
      <p className="mb-4">{message}</p>
      <div className="flex gap-2 justify-center">
        <button
          className="px-4 py-2 bg-[var(--foreground-muted)] text-[var(--foreground)] rounded hover:bg-[var(--foreground-muted)]/80"
          onClick={() => dismiss()}
        >
          {cancelText}
        </button>
        <button
          className="px-4 py-2 bg-primary text-white rounded hover:bg-primary/90"
          onClick={() => close(true)}
        >
          {confirmText}
        </button>
      </div>
    </div>
  );
}
