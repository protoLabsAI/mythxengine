"use client";

import { useState, useRef, useEffect, useCallback, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { cn, generateUUID } from "@/lib/utils";
import { isToolResult } from "@/lib/tool-result-detector";
import { filterStageNarrative } from "@/lib/message-output-filter";
import { Send, Loader2 } from "lucide-react";
import { useRpgAgent } from "@/hooks";

interface ChatInterfaceProps {
  worldId: string;
  sessionId: string;
}

export function ChatInterface({
  worldId,
  sessionId,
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
      id: generateUUID(),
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
      <div className="flex flex-col h-full bg-[var(--background)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30">
          <h2 className="text-lg font-pixel font-semibold text-red-400">Error</h2>
        </div>
        <div className="flex-1 p-4 flex items-center justify-center">
          <p className="text-red-300 font-pixel">{error.message}</p>
        </div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="flex flex-col h-full bg-[var(--background)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="flex-1 p-4 flex items-center justify-center">
          <p className="text-[var(--foreground-secondary)] font-pixel">Loading agent...</p>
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

  // Filter to only show text messages with content (exclude system and tool results)
  // Also suppress narrative text that follows stage changes (stage-centric UI displays it)
  const filteredMessages = filterStageNarrative(agent.messages);
  const visibleMessages = filteredMessages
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
    <div className="flex flex-col h-full bg-[var(--background)] rounded-none border-2 border-[var(--foreground-muted)]/30">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30">
        <h2 className="text-lg font-pixel font-semibold text-[var(--accent)]">Game Master</h2>
        <p className="text-xs font-pixel text-[var(--foreground-muted)]">
          {agentState?.currentActivity || (agent.isRunning ? "Thinking..." : "Ready")}
        </p>
      </div>

      {/* Messages Area */}
      <ScrollArea
        ref={scrollAreaRef}
        className="flex-1 p-4 space-y-4"
      >
        {visibleMessages.length === 0 && !agent.isRunning && (
          <div className="text-center text-[var(--foreground-muted)] font-pixel py-8">
            <p>Start your adventure by typing a message below...</p>
          </div>
        )}

        <div className="space-y-4">
          {visibleMessages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        </div>

        {(agent.isRunning || agentState?.currentActivity) && (
          <div className="flex items-center gap-2 text-[var(--foreground-secondary)]">
            <Loader2 className="w-4 h-4 animate-pixel-spin" />
            <span className="text-sm font-pixel">
              {agentState?.currentActivity || "The GM is preparing..."}
            </span>
          </div>
        )}
      </ScrollArea>

      {/* Input Area */}
      <div className="p-4 border-t-2 border-[var(--foreground-muted)]/30">
        <div className="flex gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="What do you do?"
            disabled={agent.isRunning}
            className="flex-1 rounded-none font-pixel"
          />
          <Button
            onClick={handleSend}
            disabled={!inputValue.trim() || agent.isRunning}
            size="icon"
            className="rounded-none"
          >
            {agent.isRunning ? (
              <Loader2 className="w-4 h-4 animate-pixel-spin" />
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
          "max-w-[85%] rounded-none px-4 py-2 border-2",
          isUser
            ? "bg-[var(--primary)] text-white border-[var(--primary)]"
            : "bg-[var(--surface)] text-[var(--foreground)] border-[var(--foreground-muted)]/30"
        )}
      >
        {!isUser && (
          <div className="text-xs font-pixel text-[var(--accent)] mb-1 font-semibold">
            Game Master
          </div>
        )}
        {isUser ? (
          <div className="whitespace-pre-wrap text-sm font-pixel">
            {message.content}
          </div>
        ) : (
          <div className="prose prose-sm prose-invert max-w-none">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                // Headings - using accent color
                h1: ({ children }) => <h1 className="text-xl font-pixel font-bold text-[var(--accent)] mt-4 mb-2 first:mt-0">{children}</h1>,
                h2: ({ children }) => <h2 className="text-lg font-pixel font-bold text-[var(--accent)] mt-3 mb-2 first:mt-0">{children}</h2>,
                h3: ({ children }) => <h3 className="text-base font-pixel font-semibold text-[var(--accent)] mt-2 mb-1 first:mt-0">{children}</h3>,
                // Paragraphs
                p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
                // Lists
                ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                li: ({ children }) => <li className="text-[var(--foreground)]">{children}</li>,
                // Emphasis
                strong: ({ children }) => <strong className="font-bold text-[var(--accent)]">{children}</strong>,
                em: ({ children }) => <em className="italic text-[var(--foreground-secondary)]">{children}</em>,
                // Code - handle inline vs block
                code: ({ children, className }) => {
                  // Block code has className like "language-xxx", inline code has no className
                  const isBlock = className?.startsWith("language-");
                  return isBlock ? (
                    <code className="text-[var(--accent)] text-xs font-mono">{children}</code>
                  ) : (
                    <code className="bg-[var(--background)] px-1 py-0.5 rounded-none text-[var(--accent)] text-xs font-mono">{children}</code>
                  );
                },
                pre: ({ children }) => <pre className="bg-[var(--background)] p-2 rounded-none border-2 border-[var(--foreground-muted)]/30 mb-2 overflow-x-auto">{children}</pre>,
                // Horizontal rule
                hr: () => <hr className="border-[var(--foreground-muted)]/50 my-3" />,
                // Blockquote
                blockquote: ({ children }) => (
                  <blockquote className="border-l-4 border-[var(--accent)] pl-3 italic text-[var(--foreground-secondary)] my-2">
                    {children}
                  </blockquote>
                ),
                // Links
                a: ({ href, children }) => (
                  <a href={href} className="text-[var(--accent)] hover:text-[var(--accent)]/80 underline" target="_blank" rel="noopener noreferrer">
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
