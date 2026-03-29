"use client";

import { useState, useEffect, useRef } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";

interface DebugEvent {
  time: string;
  type: string;
  channel: string;
}

export function MultiplayerDebugPanel({ sessionId }: { sessionId: string }) {
  const ctx = useEventBusContext();
  const { connectionState, subscribe } = ctx;
  const [events, setEvents] = useState<DebugEvent[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    const channels = [
      `session:${sessionId}:chat`,
      `session:${sessionId}:state`,
      `session:${sessionId}:interrupt`,
    ];

    const unsubs = channels.map((channel) =>
      subscribe(channel, (event: { type: string; channel: string }) => {
        const entry: DebugEvent = {
          time: new Date().toLocaleTimeString("en-US", {
            hour12: false,
            fractionalSecondDigits: 1,
          }),
          type: event.type,
          channel: channel.split(":").pop() ?? channel,
        };
        setEvents((prev) => [...prev.slice(-19), entry]);
      })
    );

    return () => unsubs.forEach((u) => u());
  }, [sessionId, subscribe]);

  return (
    <div
      style={{
        position: "fixed",
        bottom: 8,
        left: 8,
        zIndex: 9999,
        background: "rgba(0,0,0,0.9)",
        border: "1px solid #444",
        borderRadius: 4,
        padding: collapsed ? 4 : 8,
        fontFamily: "monospace",
        fontSize: 10,
        color: "#0f0",
        maxWidth: 360,
        maxHeight: collapsed ? 24 : 300,
        overflow: "auto",
      }}
    >
      <div
        style={{ cursor: "pointer", marginBottom: collapsed ? 0 : 4, color: "#888" }}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? "▶ DEBUG" : "▼ DEBUG — click to collapse"}
      </div>

      {!collapsed && (
        <>
          <div style={{ marginBottom: 4 }}>
            <span style={{ color: "#888" }}>WS: </span>
            <span
              style={{
                color:
                  connectionState === "connected"
                    ? "#0f0"
                    : connectionState === "connecting"
                      ? "#ff0"
                      : "#f00",
              }}
            >
              {connectionState}
            </span>
          </div>

          <div style={{ marginBottom: 4 }}>
            <span style={{ color: "#888" }}>Events ({events.length}):</span>
          </div>

          {events.length === 0 ? (
            <div style={{ color: "#666" }}>No events yet</div>
          ) : (
            events.map((e, i) => (
              <div key={i} style={{ whiteSpace: "nowrap" }}>
                <span style={{ color: "#666" }}>{e.time}</span>{" "}
                <span
                  style={{
                    color: e.type.includes("GAME_STARTED")
                      ? "#f0f"
                      : e.type.includes("STREAM")
                        ? "#0ff"
                        : e.type.includes("ACTION")
                          ? "#ff0"
                          : "#0f0",
                  }}
                >
                  {e.type}
                </span>{" "}
                <span style={{ color: "#555" }}>{e.channel}</span>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
