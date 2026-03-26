"use client";

/**
 * useActHistory — manages act history for a session
 *
 * Fetches act summaries on mount, provides lazy-loading for full acts,
 * and can be refreshed when acts close.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { ActSummary } from "@/types/acts";

interface ExpandedAct {
  actNumber: number;
  messages: unknown[];
  loading: boolean;
}

export interface UseActHistoryReturn {
  actSummaries: ActSummary[];
  expandedActs: Map<number, ExpandedAct>;
  expandAct: (actNumber: number) => Promise<void>;
  collapseAct: (actNumber: number) => void;
  loading: boolean;
  refresh: () => Promise<void>;
}

export function useActHistory(sessionId: string): UseActHistoryReturn {
  const [actSummaries, setActSummaries] = useState<ActSummary[]>([]);
  const [expandedActs, setExpandedActs] = useState<Map<number, ExpandedAct>>(new Map());
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  const fetchSummaries = useCallback(async () => {
    if (!sessionId) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts`);
      if (res.ok) {
        const data = await res.json();
        if (mountedRef.current) {
          setActSummaries(data.acts ?? []);
        }
      }
    } catch (err) {
      console.error("[useActHistory] Failed to fetch summaries:", err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    fetchSummaries();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchSummaries]);

  const expandAct = useCallback(
    async (actNumber: number) => {
      setExpandedActs((prev) => {
        const next = new Map(prev);
        next.set(actNumber, { actNumber, messages: [], loading: true });
        return next;
      });

      try {
        const res = await fetch(`/api/sessions/${sessionId}/acts/${actNumber}`);
        if (res.ok) {
          const data = await res.json();
          if (mountedRef.current) {
            setExpandedActs((prev) => {
              const next = new Map(prev);
              next.set(actNumber, {
                actNumber,
                messages: data.act?.messages ?? [],
                loading: false,
              });
              return next;
            });
          }
        } else {
          // Non-ok response — remove the loading entry
          if (mountedRef.current) {
            setExpandedActs((prev) => {
              const next = new Map(prev);
              next.delete(actNumber);
              return next;
            });
          }
        }
      } catch (err) {
        console.error(`[useActHistory] Failed to expand act ${actNumber}:`, err);
        setExpandedActs((prev) => {
          const next = new Map(prev);
          next.delete(actNumber);
          return next;
        });
      }
    },
    [sessionId]
  );

  const collapseAct = useCallback((actNumber: number) => {
    setExpandedActs((prev) => {
      const next = new Map(prev);
      next.delete(actNumber);
      return next;
    });
  }, []);

  return { actSummaries, expandedActs, expandAct, collapseAct, loading, refresh: fetchSummaries };
}
