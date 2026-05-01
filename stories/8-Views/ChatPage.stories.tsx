import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ChatSessionList } from "@/components/chat/ChatSessionList";
import { ChatHeader } from "@/components/chat/ChatHeader";
import type { ChatSession } from "@/stores/chat-store";

/**
 * ChatPage provides a standalone AI chat experience with session management.
 * Features a sidebar for switching between conversations and a GlyphKit-styled
 * chat interface.
 *
 * Note: The actual ChatPage uses AI SDK hooks and Zustand store.
 * This story demonstrates the layout using mock data.
 */
const meta: Meta = {
  title: "8 Views/ChatPage",
  parameters: {
    layout: "fullscreen",
    viewport: {
      defaultViewport: "retro4x3",
    },
  },
};

export default meta;
type Story = StoryObj;

// ---- Mock Data -------------------------------------------------------------

const now = new Date();

function makeSession(
  id: string,
  title: string,
  minutesAgo: number,
  messageCount: number
): ChatSession {
  const date = new Date(now.getTime() - minutesAgo * 60 * 1000);
  return {
    id,
    title,
    createdAt: date.toISOString(),
    updatedAt: date.toISOString(),
    messageCount,
  };
}

const mockSessions: ChatSession[] = [
  makeSession("s1", "World-building brainstorm", 2, 12),
  makeSession("s2", "NPC ideas for tavern", 45, 8),
  makeSession("s3", "Rules: grappling mechanics", 180, 3),
];

interface MockMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const mockMessages: MockMessage[] = [
  {
    id: "m1",
    role: "user",
    content:
      "I need help brainstorming a desert campaign setting. What are some unique features I could include?",
  },
  {
    id: "m2",
    role: "assistant",
    content:
      "Here are some compelling features for a desert campaign:\n\n" +
      "**Terrain Features**\n" +
      "- Glass deserts formed by ancient magical explosions\n" +
      "- Underground river networks accessible through sinkholes\n" +
      "- Shifting sand dunes that reveal and conceal ruins on a cycle\n\n" +
      "**Cultural Elements**\n" +
      "- Nomadic merchant caravans that serve as mobile cities\n" +
      "- Water-hoarding cults that control oasis access\n" +
      "- Sand-sailors who navigate dune seas on wind-powered vessels\n\n" +
      "Would you like me to expand on any of these?",
  },
  {
    id: "m3",
    role: "user",
    content:
      "The glass desert sounds amazing. Tell me more about what caused it and what creatures might live there.",
  },
  {
    id: "m4",
    role: "assistant",
    content:
      "**The Vitreous Expanse** -- a region of fused sand stretching for miles.\n\n" +
      "**Origin**: During the Arcane War, a circle of battlemages channeled a devastating ritual that " +
      "went catastrophically wrong. The resulting energy pulse superheated the sand across an entire " +
      "valley, fusing it into glass. The impact crater at the center still radiates faint magical energy.\n\n" +
      "**Creatures**:\n" +
      "- **Glass Scorpions** -- transparent predators nearly invisible on the glass surface\n" +
      "- **Prism Elementals** -- beings of refracted light that emerge at dawn and dusk\n" +
      "- **Sand Wraiths** -- spirits of the battlemages, trapped in the glass\n" +
      "- **Crystal Worms** -- burrowers that tunnel through the glass, creating musical resonance\n\n" +
      "The glass surface makes stealth nearly impossible (footsteps echo) but provides " +
      "excellent visibility in all directions.",
  },
];

// ---- Mock Message Bubbles --------------------------------------------------

function UserBubble({ content }: { content: string }) {
  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-end"
    >
      <div className="max-w-[85%] border-2 border-[var(--primary)]/40 bg-[var(--primary)]/15 rounded-none">
        <div className="px-3 py-1 border-b-2 border-[var(--primary)]/20 font-pixel text-[8px] uppercase tracking-wider text-[var(--primary)]">
          You
        </div>
        <div className="px-3 py-2">
          <p className="text-sm leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">
            {content}
          </p>
        </div>
      </div>
    </PixelMotion>
  );
}

function AssistantBubble({ content }: { content: string }) {
  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-start"
    >
      <div className="max-w-[85%] border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] rounded-none">
        <div className="px-3 py-1 border-b-2 border-[var(--accent)]/15 font-pixel text-[8px] uppercase tracking-wider text-[var(--accent)]">
          Assistant
        </div>
        <div className="px-3 py-2">
          <div className="text-sm leading-relaxed text-[var(--foreground)] whitespace-pre-wrap [&_strong]:text-[var(--accent)] [&_em]:text-[var(--foreground-secondary)]">
            {content}
          </div>
        </div>
      </div>
    </PixelMotion>
  );
}

function ChatEmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center">
        <div
          className="font-pixel text-[10px] uppercase tracking-wider mb-3"
          style={{ color: "var(--accent)" }}
        >
          Mythx Chat
        </div>
        <p className="text-sm max-w-[300px]" style={{ color: "var(--foreground-muted)" }}>
          Ask about world-building, rules, NPCs, encounters, or anything TTRPG.
        </p>
      </div>
    </div>
  );
}

// ---- Mock ChatPage Layout --------------------------------------------------

function MockChatPage({
  sessions,
  currentSessionId,
  messages,
  showSidebar = true,
  isStreaming = false,
}: {
  sessions: ChatSession[];
  currentSessionId: string | null;
  messages: MockMessage[];
  showSidebar?: boolean;
  isStreaming?: boolean;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(showSidebar);
  const currentSession = sessions.find((s) => s.id === currentSessionId);

  return (
    <div
      className="h-full flex flex-col rounded-none overflow-hidden"
      style={{ background: "var(--background)" }}
    >
      <ChatHeader
        sessionTitle={currentSession?.title}
        isStreaming={isStreaming}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onNewChat={() => {}}
      />

      <div className="flex-1 flex min-h-0">
        {sidebarOpen && (
          <aside className="w-56 flex-shrink-0">
            <ChatSessionList
              sessions={sessions}
              currentSessionId={currentSessionId}
              onSelectSession={() => {}}
              onNewChat={() => {}}
              onDeleteSession={() => {}}
              className="h-full"
            />
          </aside>
        )}

        <div className="flex-1 flex flex-col min-w-0" style={{ background: "var(--surface)" }}>
          <ScrollArea variant="pixel" className="flex-1 min-h-0">
            <div className="p-3 space-y-3">
              {messages.length === 0 ? (
                <ChatEmptyState />
              ) : (
                messages.map((msg) =>
                  msg.role === "user" ? (
                    <UserBubble key={msg.id} content={msg.content} />
                  ) : (
                    <AssistantBubble key={msg.id} content={msg.content} />
                  )
                )
              )}
              {isStreaming && (
                <PixelMotion
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex justify-start"
                >
                  <div className="bg-[var(--surface-elevated)] border-2 border-[var(--accent)]/30 rounded-none px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-pixel text-[8px] uppercase text-[var(--accent)] mr-1">
                        AI
                      </span>
                      <span
                        className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
                        style={{ animationDelay: "0ms" }}
                      />
                      <span
                        className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
                        style={{ animationDelay: "250ms" }}
                      />
                      <span
                        className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
                        style={{ animationDelay: "500ms" }}
                      />
                    </div>
                  </div>
                </PixelMotion>
              )}
            </div>
          </ScrollArea>

          <form className="flex-shrink-0 p-2 border-t-2" style={{ borderColor: "var(--primary)" }}>
            <div className="flex gap-2">
              <Input
                variant="pixel"
                placeholder={isStreaming ? "Waiting for response..." : "Type a message..."}
                disabled={isStreaming}
                className="flex-1 text-sm"
              />
              {isStreaming ? (
                <Button type="button" variant="pixel" size="sm" pixelFont>
                  Stop
                </Button>
              ) : (
                <Button type="submit" variant="pixel" size="sm" pixelFont disabled>
                  Send
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

// ---- Stories ---------------------------------------------------------------

/** Default empty state -- new session, no messages */
export const Default: Story = {
  render: () => (
    <div className="h-screen">
      <MockChatPage sessions={mockSessions} currentSessionId="s1" messages={[]} />
    </div>
  ),
};

/** With conversation messages */
export const WithMessages: Story = {
  render: () => (
    <div className="h-screen">
      <MockChatPage sessions={mockSessions} currentSessionId="s1" messages={mockMessages} />
    </div>
  ),
};

/** Sidebar collapsed -- more room for chat */
export const SidebarCollapsed: Story = {
  render: () => (
    <div className="h-screen">
      <MockChatPage
        sessions={mockSessions}
        currentSessionId="s1"
        messages={mockMessages}
        showSidebar={false}
      />
    </div>
  ),
};

/** Streaming state -- AI is responding */
export const Streaming: Story = {
  render: () => (
    <div className="h-screen">
      <MockChatPage
        sessions={mockSessions}
        currentSessionId="s1"
        messages={mockMessages.slice(0, 3)}
        isStreaming={true}
      />
    </div>
  ),
};

/** No sessions yet */
export const FirstVisit: Story = {
  render: () => (
    <div className="h-screen">
      <MockChatPage
        sessions={[makeSession("s1", "New Chat", 0, 0)]}
        currentSessionId="s1"
        messages={[]}
      />
    </div>
  ),
};
