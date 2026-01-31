"use client";

import { useState, useRef, useEffect, useCallback, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "@/lib/utils";
import { Send, Loader2 } from "lucide-react";
import { useRpgAgent } from "@/hooks";

interface ChatInterfaceProps {
  worldId: string;
  sessionId: string;
  hasExistingSession?: boolean;
}

export function ChatInterface({
  worldId,
  sessionId,
  hasExistingSession = false,
}: ChatInterfaceProps) {
  const [inputValue, setInputValue] = useState("");
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Access the RPG agent with session binding
  const { agent, agentState, runAgentWithContext, error } = useRpgAgent(sessionId, worldId);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (scrollAreaRef.current && agent) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [agent?.messages]);

  const handleSend = useCallback(() => {
    if (!inputValue.trim() || !agent || agent.isRunning) return;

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

  // Show error state if validation failed
  if (error) {
    return (
      <div className="flex flex-col h-full bg-gray-900 rounded-lg border border-gray-700">
        <div className="px-4 py-3 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-red-400">Error</h2>
        </div>
        <div className="flex-1 p-4 flex items-center justify-center">
          <p className="text-red-300">{error.message}</p>
        </div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="flex flex-col h-full bg-gray-900 rounded-lg border border-gray-700">
        <div className="flex-1 p-4 flex items-center justify-center">
          <p className="text-gray-400">Loading agent...</p>
        </div>
      </div>
    );
  }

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

  // Check if content looks like a raw tool result (JSON object)
  const isToolResult = (content: string): boolean => {
    const trimmed = content.trim();
    // Tool results are typically JSON objects starting with { and containing known keys
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false;
    try {
      const parsed = JSON.parse(trimmed);
      // Known tool result patterns
      const toolResultKeys = [
        "expression", "rolls", "total",           // dice rolls
        "character", "changes", "currentState",   // character updates
        "session", "characters", "combat",        // session loads
        "worldPack", "archetypes", "locations",   // world pack loads
        "success", "result", "error",             // generic tool results
      ];
      return toolResultKeys.some((key) => key in parsed);
    } catch {
      return false;
    }
  };

  // Filter to only show text messages with content (exclude system and tool results)
  const visibleMessages = agent.messages
    .filter((msg) => {
      // Exclude tool role messages
      if (msg.role === "tool") return false;
      const content = getMessageContent(msg);
      if (content === null) return false;
      if (content.startsWith("[SYSTEM:")) return false;  // Exclude system context
      if (isToolResult(content)) return false;  // Exclude raw JSON tool results
      return true;
    })
    .map((msg) => ({
      id: msg.id,
      role: msg.role as "user" | "assistant" | "system",
      content: getMessageContent(msg) as string,
    }));

  return (
    <div className="flex flex-col h-full bg-gray-900 rounded-lg border border-gray-700">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-gray-700">
        <h2 className="text-lg font-semibold text-purple-400">Game Master</h2>
        <p className="text-xs text-gray-500">
          {agentState?.currentActivity || (agent.isRunning ? "Thinking..." : "Ready")}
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

        {(agent.isRunning || agentState?.currentActivity) && (
          <div className="flex items-center gap-2 text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">
              {agentState?.currentActivity || "The GM is preparing..."}
            </span>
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
        {isUser ? (
          <div className="whitespace-pre-wrap text-sm">
            {message.content}
          </div>
        ) : (
          <div className="prose prose-sm prose-invert max-w-none">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                // Headings
                h1: ({ children }) => <h1 className="text-xl font-bold text-purple-300 mt-4 mb-2 first:mt-0">{children}</h1>,
                h2: ({ children }) => <h2 className="text-lg font-bold text-purple-300 mt-3 mb-2 first:mt-0">{children}</h2>,
                h3: ({ children }) => <h3 className="text-base font-semibold text-purple-300 mt-2 mb-1 first:mt-0">{children}</h3>,
                // Paragraphs
                p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
                // Lists
                ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                li: ({ children }) => <li className="text-gray-100">{children}</li>,
                // Emphasis
                strong: ({ children }) => <strong className="font-bold text-purple-200">{children}</strong>,
                em: ({ children }) => <em className="italic text-gray-300">{children}</em>,
                // Code - handle inline vs block
                code: ({ children, className }) => {
                  // Block code has className like "language-xxx", inline code has no className
                  const isBlock = className?.startsWith("language-");
                  return isBlock ? (
                    <code className="text-purple-300 text-xs">{children}</code>
                  ) : (
                    <code className="bg-gray-900 px-1 py-0.5 rounded text-purple-300 text-xs">{children}</code>
                  );
                },
                pre: ({ children }) => <pre className="bg-gray-900 p-2 rounded mb-2 overflow-x-auto">{children}</pre>,
                // Horizontal rule
                hr: () => <hr className="border-gray-600 my-3" />,
                // Blockquote
                blockquote: ({ children }) => (
                  <blockquote className="border-l-2 border-purple-500 pl-3 italic text-gray-300 my-2">
                    {children}
                  </blockquote>
                ),
                // Links
                a: ({ href, children }) => (
                  <a href={href} className="text-purple-400 hover:text-purple-300 underline" target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}
