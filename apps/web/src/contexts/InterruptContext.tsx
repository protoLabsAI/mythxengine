"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  ReactNode,
} from "react";
import { useEventBusContext, useEventListener } from "./EventBusContext";
import { EventTypes, Channels } from "@/server/eventBus/types";

// ============================================================================
// Types
// ============================================================================

/**
 * Types of interrupt requests
 */
export type InterruptType =
  | "PROPOSE_ACTION"
  | "CHOOSE_COMBAT_ACTION"
  | "ROLL_TEST"
  | "CONFIRMATION"
  | "SELECTION"
  | "FREE_TEXT"
  | "PUSH_ROLL"
  | "RESIST_CONSEQUENCE"
  | "SET_POSITION_EFFECT";

/**
 * Option for selection-type interrupts
 */
export interface SelectionOption {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

/**
 * Interrupt request from the agent
 */
export interface InterruptRequest {
  /** Unique ID for this interrupt */
  id: string;
  /** Type of input requested */
  type: InterruptType;
  /** Prompt to display to the player */
  prompt: string;
  /** Target character ID (if applicable) */
  characterId?: string;
  /** Additional context for the form */
  context?: {
    /** For ROLL_TEST: the skill/ability being tested */
    skill?: string;
    /** For ROLL_TEST: the difficulty */
    difficulty?: number;
    /** For SELECTION: available options */
    options?: SelectionOption[];
    /** For CHOOSE_COMBAT_ACTION: available actions */
    actions?: string[];
    /** For CONFIRMATION: default answer */
    defaultAnswer?: boolean;
    /** Timeout in milliseconds */
    timeoutMs?: number;
  };
  /** Timestamp when request was created */
  timestamp: number;
}

/**
 * Response to an interrupt
 */
export interface InterruptResponse {
  /** ID of the interrupt being responded to */
  interruptId: string;
  /** Response data (type depends on InterruptType) */
  response: unknown;
  /** Whether the player timed out */
  timedOut?: boolean;
  /** Whether the player cancelled */
  cancelled?: boolean;
}

/**
 * Context value exposed to consumers
 */
export interface InterruptContextValue {
  /** Currently active interrupt request */
  activeInterrupt: InterruptRequest | null;
  /** Resolve the interrupt with a response */
  resolve: (response: unknown) => void;
  /** Reject/cancel the interrupt */
  reject: (reason?: string) => void;
  /** Remaining time in ms (if timeout set) */
  remainingTime: number | null;
  /** Whether an interrupt is active */
  isActive: boolean;
}

// ============================================================================
// Context
// ============================================================================

const InterruptContext = createContext<InterruptContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface InterruptProviderProps {
  children: ReactNode;
  sessionId: string;
  /** Called when an interrupt is received */
  onInterrupt?: (request: InterruptRequest) => void;
  /** Called when an interrupt is resolved */
  onResolved?: (response: InterruptResponse) => void;
}

export function InterruptProvider({
  children,
  sessionId,
  onInterrupt,
  onResolved,
}: InterruptProviderProps) {
  const [activeInterrupt, setActiveInterrupt] = useState<InterruptRequest | null>(null);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  const { publish } = useEventBusContext();

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);

  /**
   * Clear all timers
   */
  const clearTimers = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setRemainingTime(null);
  }, []);

  /**
   * Handle incoming interrupt request
   */
  const handleInterruptRequest = useCallback(
    (request: InterruptRequest) => {
      console.log("[InterruptContext] Received interrupt:", request);

      // Clear any existing interrupt
      clearTimers();

      setActiveInterrupt(request);
      onInterrupt?.(request);

      // Set up timeout if specified
      const timeoutMs = request.context?.timeoutMs;
      if (timeoutMs && timeoutMs > 0) {
        setRemainingTime(timeoutMs);

        // Countdown timer (updates every second)
        countdownRef.current = setInterval(() => {
          setRemainingTime((prev) => {
            if (prev === null || prev <= 1000) return 0;
            return prev - 1000;
          });
        }, 1000);

        // Timeout timer
        timeoutRef.current = setTimeout(() => {
          console.log("[InterruptContext] Interrupt timed out");
          const response: InterruptResponse = {
            interruptId: request.id,
            response: null,
            timedOut: true,
          };

          publish(
            Channels.interrupt(sessionId),
            EventTypes.INTERRUPT_TIMEOUT,
            response
          );

          clearTimers();
          setActiveInterrupt(null);
          onResolved?.(response);
        }, timeoutMs);
      }
    },
    [sessionId, publish, clearTimers, onInterrupt, onResolved]
  );

  /**
   * Resolve the current interrupt
   */
  const resolve = useCallback(
    (response: unknown) => {
      if (!activeInterrupt) {
        console.warn("[InterruptContext] No active interrupt to resolve");
        return;
      }

      const interruptResponse: InterruptResponse = {
        interruptId: activeInterrupt.id,
        response,
      };

      console.log("[InterruptContext] Resolving interrupt:", interruptResponse);

      publish(
        Channels.interrupt(sessionId),
        EventTypes.INTERRUPT_RESPONSE,
        interruptResponse
      );

      clearTimers();
      setActiveInterrupt(null);
      onResolved?.(interruptResponse);
    },
    [activeInterrupt, sessionId, publish, clearTimers, onResolved]
  );

  /**
   * Reject/cancel the current interrupt
   */
  const reject = useCallback(
    (reason: string = "cancelled") => {
      if (!activeInterrupt) {
        console.warn("[InterruptContext] No active interrupt to reject");
        return;
      }

      const interruptResponse: InterruptResponse = {
        interruptId: activeInterrupt.id,
        response: null,
        cancelled: true,
      };

      console.log("[InterruptContext] Rejecting interrupt:", reason);

      publish(
        Channels.interrupt(sessionId),
        EventTypes.INTERRUPT_CANCEL,
        { ...interruptResponse, reason }
      );

      clearTimers();
      setActiveInterrupt(null);
      onResolved?.(interruptResponse);
    },
    [activeInterrupt, sessionId, publish, clearTimers, onResolved]
  );

  // Subscribe to interrupt requests
  useEventListener(
    Channels.interrupt(sessionId),
    (event) => {
      if (event.type === EventTypes.INTERRUPT_REQUEST) {
        handleInterruptRequest(event.payload as InterruptRequest);
      }
    },
    [handleInterruptRequest]
  );

  // Also listen on agent channel for interrupt requests
  useEventListener(
    Channels.agent(sessionId),
    (event) => {
      if (event.type === EventTypes.INTERRUPT_REQUEST) {
        handleInterruptRequest(event.payload as InterruptRequest);
      }
    },
    [handleInterruptRequest]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const value: InterruptContextValue = {
    activeInterrupt,
    resolve,
    reject,
    remainingTime,
    isActive: activeInterrupt !== null,
  };

  return (
    <InterruptContext.Provider value={value}>
      {children}
    </InterruptContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook to access interrupt context
 * @throws if used outside of InterruptProvider
 */
export function useInterrupt(): InterruptContextValue {
  const context = useContext(InterruptContext);
  if (!context) {
    throw new Error("useInterrupt must be used within an InterruptProvider");
  }
  return context;
}

/**
 * Hook to check if player input is being requested
 */
export function useIsAwaitingInput(): boolean {
  const { isActive } = useInterrupt();
  return isActive;
}
