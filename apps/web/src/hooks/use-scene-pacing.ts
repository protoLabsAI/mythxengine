"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useStage } from "@/contexts/StageContext";

/**
 * Pacing status for the current scene
 */
export type PacingStatus = "good" | "dragging" | "rushed";

/**
 * Scene type detected from game state
 */
export type SceneType = "combat" | "investigation" | "conversation" | "travel" | "default";

/**
 * Player energy level estimated from response patterns
 */
export type PlayerEnergy = "high" | "medium" | "low";

/**
 * Scene pacing state exposed by the hook
 */
export interface ScenePacingState {
  /** Current scene type */
  sceneType: SceneType;
  /** Current pacing status */
  pacing: PacingStatus;
  /** Minutes elapsed in current scene */
  minutesInScene: number;
  /** Estimated player energy */
  playerEnergy: PlayerEnergy;
  /** Contextual suggestions for pacing issues */
  suggestions: string[];
  /** Summary recommendation */
  recommendation: string;
  /** Pacing thresholds for current scene type */
  thresholds: { normal: number; long: number };
  /** Reset the scene timer (e.g., on manual scene change) */
  resetTimer: () => void;
}

/**
 * Pacing thresholds per scene type (matches backend analyze_scene tool)
 */
const PACING_THRESHOLDS: Record<SceneType, { normal: number; long: number }> = {
  combat: { normal: 20, long: 35 },
  investigation: { normal: 15, long: 25 },
  conversation: { normal: 10, long: 20 },
  travel: { normal: 5, long: 10 },
  default: { normal: 15, long: 25 },
};

/**
 * Detect scene type from game state
 */
function detectSceneType(
  hasCombat: boolean,
  stageType: string | undefined
): SceneType {
  if (hasCombat) return "combat";
  if (stageType === "combat") return "combat";
  if (stageType === "dialogue") return "conversation";
  if (stageType === "roll") return "investigation";
  return "default";
}

/**
 * Generate pacing suggestions (mirrors backend analyze_scene logic)
 */
function generateSuggestions(
  pacing: PacingStatus,
  sceneType: SceneType,
  playerEnergy: PlayerEnergy
): string[] {
  const suggestions: string[] = [];

  if (pacing === "dragging") {
    switch (sceneType) {
      case "conversation":
        suggestions.push("Have the NPC make a decision, reveal something, or end the conversation");
        suggestions.push("Interrupt with an external event (noise, arrival, urgent message)");
        break;
      case "investigation":
        suggestions.push("Provide a definitive clue or confirm there's nothing more here");
        suggestions.push("Introduce a complication (someone notices them, time pressure)");
        break;
      case "travel":
        suggestions.push("Skip ahead: 'After an uneventful journey, you arrive...'");
        suggestions.push("Interrupt with an encounter only if it advances the story");
        break;
      case "combat":
        suggestions.push("Have enemies retreat, surrender, or the environment change");
        suggestions.push("Describe a decisive moment that could end things");
        break;
      default:
        suggestions.push("Identify the next meaningful choice and cut to it");
        suggestions.push("Ask 'What are you trying to accomplish?' to refocus");
    }
  } else if (pacing === "rushed") {
    suggestions.push("Let the moment breathe - not everything needs immediate resolution");
    suggestions.push("Add sensory details to ground the scene");
  }

  if (playerEnergy === "low" && pacing !== "rushed") {
    suggestions.push("Players seem disengaged - consider a dramatic reveal or action beat");
  }

  return suggestions;
}

/**
 * useScenePacing - Track scene pacing in real-time
 *
 * Monitors scene elapsed time, detects scene type from game state,
 * and computes pacing status using the same thresholds as the
 * backend analyze_scene tool.
 *
 * Resets automatically when stage type changes.
 */
export function useScenePacing(): ScenePacingState {
  const { state } = useGameState();
  const { state: stageState } = useStage();

  const [minutesInScene, setMinutesInScene] = useState(0);
  const [playerEnergy, setPlayerEnergy] = useState<PlayerEnergy>("medium");
  const sceneStartRef = useRef(Date.now());
  const lastResponseTimesRef = useRef<number[]>([]);
  const lastActivityRef = useRef(Date.now());

  // Reset timer function
  const resetTimer = useCallback(() => {
    sceneStartRef.current = Date.now();
    setMinutesInScene(0);
    lastResponseTimesRef.current = [];
    setPlayerEnergy("medium");
  }, []);

  // Reset timer when stage type changes
  const prevStageRef = useRef(stageState.currentStage);
  useEffect(() => {
    if (stageState.currentStage !== prevStageRef.current) {
      prevStageRef.current = stageState.currentStage;
      resetTimer();
    }
  }, [stageState.currentStage, resetTimer]);

  // Update elapsed time every 10 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      const elapsed = (Date.now() - sceneStartRef.current) / 60000;
      setMinutesInScene(Math.round(elapsed * 10) / 10);
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Track player energy from activity patterns
  // When game state changes, record a "response" timestamp
  useEffect(() => {
    const now = Date.now();
    const gap = (now - lastActivityRef.current) / 1000;
    lastActivityRef.current = now;

    if (gap > 0 && gap < 300) {
      const times = lastResponseTimesRef.current;
      times.push(gap);
      // Keep last 5 response gaps
      if (times.length > 5) times.shift();

      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      if (avg < 5) setPlayerEnergy("high");
      else if (avg <= 15) setPlayerEnergy("medium");
      else setPlayerEnergy("low");
    }
  }, [state.characters, state.combat, state.time]);

  // Compute scene type
  const hasCombat = state.combat !== null && state.combat.active;
  const sceneType = detectSceneType(hasCombat, stageState.currentStage);
  const thresholds = PACING_THRESHOLDS[sceneType];

  // Compute pacing status
  let pacing: PacingStatus;
  if (minutesInScene < 3) {
    pacing = "rushed";
  } else if (
    minutesInScene > thresholds.long ||
    (minutesInScene > thresholds.normal && playerEnergy === "low")
  ) {
    pacing = "dragging";
  } else {
    pacing = "good";
  }

  // Generate suggestions
  const suggestions = generateSuggestions(pacing, sceneType, playerEnergy);

  // Add clock pressure suggestion
  if ((state.clocks?.length ?? 0) > 0 && pacing !== "rushed") {
    suggestions.push("Active clocks running - consider time pressure");
  }

  const recommendation =
    pacing === "dragging"
      ? "Consider cutting to the next meaningful choice"
      : pacing === "rushed"
        ? "Let the scene develop before moving on"
        : "Pacing is good - continue as needed";

  return {
    sceneType,
    pacing,
    minutesInScene,
    playerEnergy,
    suggestions,
    recommendation,
    thresholds,
    resetTimer,
  };
}
