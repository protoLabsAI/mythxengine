"use client";

import { useState, useRef, useEffect, useCallback, type KeyboardEvent } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "@/lib/utils";
import { Send, Loader2 } from "lucide-react";
import { useRpgAgent } from "@/hooks";

interface ChatInterfaceProps {
  worldId: string;
  sessionId: string;
  sessionName: string | null;
  hasExistingSession?: boolean;
}

export function ChatInterface({
  worldId,
  sessionId,
  sessionName,
  hasExistingSession = false,
}: ChatInterfaceProps) {
  const [inputValue, setInputValue] = useState("");
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Access the RPG agent with session binding
  const { agent, runAgentWithContext } = useRpgAgent(sessionId, worldId);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [agent.messages]);

  const handleSend = useCallback(() => {
    if (!inputValue.trim() || agent.isRunning) return;

    // Add the user message and run the agent with context injection
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user" as const,
      content: inputValue.trim(),
    });
    // Use context-aware run that injects session/world IDs on first call
    runAgentWithContext();

    setInputValue("");
  }, [inputValue, agent, runAgentWithContext]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  // Helper to extract string content from message
  const getMessageContent = (msg: (typeof agent.messages)[number]): string | null => {
    if (!msg.content) return null;
    if (typeof msg.content === "string") return msg.content;
    if (Array.isArray(msg.content)) {
      const textPart = msg.content.find((p) => p.type === "text");
      return textPart && "text" in textPart ? textPart.text : null;
    }
    return null;
  };

  // Filter to only show text messages with content
  const visibleMessages = agent.messages
    .map((msg) => ({
      id: msg.id,
      role: msg.role as "user" | "assistant" | "system",
      content: getMessageContent(msg),
    }))
    .filter((msg) => msg.content !== null && !msg.content.startsWith("[SYSTEM:"))
    .map((msg) => ({ ...msg, content: msg.content as string }));

  return (
    <div className="flex flex-col h-full bg-gray-900 rounded-lg border border-gray-700">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-gray-700">
        <h2 className="text-lg font-semibold text-purple-400">Game Master</h2>
        <p className="text-xs text-gray-500">
          {agent.isRunning ? "Thinking..." : "Ready"}
        </p>
      </div>

      {/* Messages Area */}
      <ScrollArea
        ref={scrollAreaRef}
        className="flex-1 p-4 space-y-4"
      >
        {visibleMessages.length === 0 && !agent.isRunning && (
          <div className="text-center text-gray-500 py-8">
            <p>Start your adventure by typing a message below...</p>
          </div>
        )}

        <div className="space-y-4">
          {visibleMessages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        </div>

        {agent.isRunning && (
          <div className="flex items-center gap-2 text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">The GM is preparing...</span>
          </div>
        )}
      </ScrollArea>

      {/* Input Area */}
      <div className="p-4 border-t border-gray-700">
        <div className="flex gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="What do you do?"
            disabled={agent.isRunning}
            className="flex-1"
          />
          <Button
            onClick={handleSend}
            disabled={!inputValue.trim() || agent.isRunning}
            size="icon"
          >
            {agent.isRunning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Individual message component
interface AgentMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

function ChatMessage({ message }: { message: AgentMessage }) {
  const isUser = message.role === "user";

  return (
    <div
      className={cn(
        "flex",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      <div
        className={cn(
          "max-w-[85%] rounded-lg px-4 py-2",
          isUser
            ? "bg-purple-600 text-white"
            : "bg-gray-800 text-gray-100"
        )}
      >
        {!isUser && (
          <div className="text-xs text-purple-400 mb-1 font-semibold">
            Game Master
          </div>
        )}
        <div className="whitespace-pre-wrap text-sm">
          {message.content}
        </div>
      </div>
    </div>
  );
}
