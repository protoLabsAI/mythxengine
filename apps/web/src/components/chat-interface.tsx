"use client";

import { useCopilotChat, useCopilotReadable } from "@copilotkit/react-core";
import { Role, TextMessage, type Message } from "@copilotkit/runtime-client-gql";
import { useState, useRef, useEffect, useCallback, type KeyboardEvent } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "@/lib/utils";
import { Send, Loader2 } from "lucide-react";

interface ChatInterfaceProps {
  worldId: string;
  sessionId: string;
  sessionName: string | null;
  onRecapComplete?: () => void;
}

export function ChatInterface({
  worldId,
  sessionId,
  sessionName,
  onRecapComplete,
}: ChatInterfaceProps) {
  const [inputValue, setInputValue] = useState("");
  const [hasTriggeredRecap, setHasTriggeredRecap] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Use the copilot chat hook for messages
  const { visibleMessages = [], appendMessage, isLoading } = useCopilotChat();

  // Provide context to the agent
  useCopilotReadable({
    description: "Current world pack ID for this session",
    value: worldId,
  });

  useCopilotReadable({
    description: "Current session ID",
    value: sessionId,
  });

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [visibleMessages]);

  // Auto-trigger recap when ready
  const messageCount = visibleMessages?.length ?? 0;
  useEffect(() => {
    if (!hasTriggeredRecap && !isLoading && messageCount === 0) {
      setHasTriggeredRecap(true);

      const sessionTitle = sessionName ?? "your adventure";
      const recapPrompt = `[SYSTEM: Session started for "${sessionTitle}" in world "${worldId}". Load the session state and provide a "Last time on ${sessionTitle}..." style recap if there's existing progress, or welcome the player and help them get started if this is new.]`;

      // Send the recap request
      appendMessage(new TextMessage({
        role: Role.User,
        content: recapPrompt,
      }));

      onRecapComplete?.();
    }
  }, [hasTriggeredRecap, isLoading, messageCount, sessionName, worldId, appendMessage, onRecapComplete]);

  const handleSend = useCallback(() => {
    if (!inputValue.trim() || isLoading) return;

    appendMessage(new TextMessage({
      role: Role.User,
      content: inputValue.trim(),
    }));

    setInputValue("");
  }, [inputValue, isLoading, appendMessage]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className="flex flex-col h-full bg-gray-900 rounded-lg border border-gray-700">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-gray-700">
        <h2 className="text-lg font-semibold text-purple-400">Game Master</h2>
        <p className="text-xs text-gray-500">
          {isLoading ? "Thinking..." : "Ready"}
        </p>
      </div>

      {/* Messages Area */}
      <ScrollArea
        ref={scrollAreaRef}
        className="flex-1 p-4 space-y-4"
      >
        {messageCount === 0 && !isLoading && (
          <div className="text-center text-gray-500 py-8">
            <p>Starting your adventure...</p>
          </div>
        )}

        <div className="space-y-4">
          {visibleMessages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        </div>

        {isLoading && (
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
            disabled={isLoading}
            className="flex-1"
          />
          <Button
            onClick={handleSend}
            disabled={!inputValue.trim() || isLoading}
            size="icon"
          >
            {isLoading ? (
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
function ChatMessage({ message }: { message: Message }) {
  // Cast to any to access properties - Message type is complex union
  const msg = message as unknown as { id: string; role?: string; content?: string };

  // Only render text messages with content
  if (!msg.content) return null;

  const isUser = msg.role === "user";
  const isSystem = isUser && msg.content.startsWith("[SYSTEM:");

  // Don't render system messages
  if (isSystem) return null;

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
          {msg.content}
        </div>
      </div>
    </div>
  );
}
