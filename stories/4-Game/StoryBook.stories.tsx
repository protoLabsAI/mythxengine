import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { SourcebookPage } from "@/components/world-browser/SourcebookPage";
import {
  StoryBook,
  StoryBookPage,
  SAMPLE_PAGES,
  type SamplePage,
  type SamplePageBlock,
} from "@/components/story-book";

/**
 * StoryBook turns a play-session's history into a flippable book.
 *
 * Each page is a scene-bounded act (or, mocked here, a hand-authored
 * sample) styled to match the world sourcebook surface — parchment
 * background, gold pixel border, drop caps, image slots. Pages slide
 * left/right under user-driven prev/next; scrolling within a page is
 * the user's. New pages arriving mid-read announce themselves via a
 * "next page ready" pill rather than hijacking the view.
 *
 * Direction: book-as-the-UX, not chat-as-the-UX. The same data we
 * already have server-side (acts) drives the book; story_pages keep
 * powering the prompt compaction unchanged.
 */

const meta: Meta<typeof StoryBook> = {
  title: "4 Game/StoryBook",
  component: StoryBook,
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "retro4x3" },
  },
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)] p-3">
        <div className="h-full max-w-3xl mx-auto">
          <Story />
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof StoryBook>;

// ─── Block renderer ──────────────────────────────────────────────────────────
// Maps the SamplePageBlock fixture recipes onto JSX so the same
// fixture array can drive every story. Production wiring will swap
// this for a renderer that walks UIMessage parts (text + tool cards).

function renderBlock(block: SamplePageBlock, key: number): React.ReactNode {
  switch (block.kind) {
    case "dropcap":
      return <SourcebookPage.DropCap key={key}>{block.text}</SourcebookPage.DropCap>;
    case "para":
      return (
        <p
          key={key}
          className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-relaxed mt-3"
        >
          {block.text}
        </p>
      );
    case "portrait":
      return (
        <SourcebookPage.ImageSlot
          key={key}
          src={block.src}
          alt={block.alt}
          caption={block.caption}
          position={block.position ?? "right"}
        />
      );
    case "dialogue":
      return (
        <blockquote
          key={key}
          className="my-3 pl-3 border-l-4 border-[var(--accent)]/60 italic text-[length:var(--typo-body)] text-[var(--foreground-secondary)]"
        >
          <span className="font-pixel uppercase text-[10px] tracking-widest text-[var(--accent)] block mb-1 not-italic">
            {block.speaker}
          </span>
          “{block.text}”
        </blockquote>
      );
    case "outcome":
      return (
        <p
          key={key}
          className="my-3 px-3 py-2 border-2 border-[var(--accent)]/40 bg-[var(--accent)]/5 font-pixel text-[length:var(--typo-secondary)] text-[var(--foreground-secondary)] uppercase tracking-wider"
        >
          {block.text}
        </p>
      );
    default:
      return null;
  }
}

function buildPages(samples: SamplePage[]): React.ReactNode[] {
  const total = samples.length;
  return samples.map((p) => (
    <StoryBookPage
      key={p.pageNumber}
      pageNumber={p.pageNumber}
      totalPages={total}
      sceneTitle={p.sceneTitle}
      locationName={p.locationName}
      heroImageUrl={p.heroImageUrl}
      heroCaption={p.heroCaption}
    >
      {p.body.map(renderBlock)}
    </StoryBookPage>
  ));
}

// ─── Stateful wrapper ────────────────────────────────────────────────────────
// StoryBook is a controlled component (currentPageIndex + onPageChange).
// The stories need a small wrapper to hold the page-index state so the
// nav buttons and arrow keys do something visible.

function StoryBookWithState({
  pages,
  startIndex = 0,
  nextPageReady,
  withShare,
}: {
  pages: React.ReactNode[];
  startIndex?: number;
  nextPageReady?: boolean;
  withShare?: boolean;
}) {
  const [index, setIndex] = useState(startIndex);
  return (
    <StoryBook
      pages={pages}
      currentPageIndex={index}
      onPageChange={setIndex}
      nextPageReady={nextPageReady}
      onShare={withShare ? () => alert("share clicked — wire me up") : undefined}
    />
  );
}

// ─── Stories ─────────────────────────────────────────────────────────────────

/**
 * Default — four-page sample story with full prev/next navigation.
 * Use the buttons or arrow keys to flip through.
 */
export const Default: Story = {
  render: () => <StoryBookWithState pages={buildPages(SAMPLE_PAGES)} />,
};

/**
 * WithShare — same book, with the share affordance enabled. The
 * production wiring will copy a `?page=N` permalink; this story
 * stubs it to an alert.
 */
export const WithShare: Story = {
  render: () => <StoryBookWithState pages={buildPages(SAMPLE_PAGES)} withShare />,
};

/**
 * StreamingNewPage — the user is reading page 2 while a new page
 * lands at the end. The "Next page ready →" pill appears bottom-
 * right; clicking jumps to the latest page.
 */
export const StreamingNewPage: Story = {
  render: () => (
    <StoryBookWithState pages={buildPages(SAMPLE_PAGES)} startIndex={1} nextPageReady />
  ),
};

/**
 * SinglePage — only one page exists yet (e.g. session just began).
 * Both nav buttons are disabled.
 */
export const SinglePage: Story = {
  render: () => <StoryBookWithState pages={buildPages(SAMPLE_PAGES.slice(0, 1))} />,
};

/**
 * MidStory — opens on page 3 of 4 so the back-navigation feel is
 * immediately visible.
 */
export const MidStory: Story = {
  render: () => <StoryBookWithState pages={buildPages(SAMPLE_PAGES)} startIndex={2} />,
};
