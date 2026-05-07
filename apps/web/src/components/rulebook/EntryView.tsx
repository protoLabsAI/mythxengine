"use client";

import { Icon } from "@mythxengine/mythx-theme";
import type {
  Audience,
  Chapter,
  Entry,
  EntryKind,
  RulebookIndex,
  Section,
} from "@mythxengine/rulebook";
import { backlinksTo } from "@mythxengine/rulebook";
import Link from "next/link";
import { ContentBlockView } from "./ContentBlocks";
import { entryHref } from "./href";
import { InlineMarkdown } from "./InlineMarkdown";
import { useRulebookFilter } from "./RulebookFilterContext";

/**
 * EntryView — full rendering of a single rulebook entry.
 *
 * Layout: header with breadcrumb-style chapter+section, kind/audience
 * badges, the summary as a leading paragraph, then the body blocks,
 * then optional examples, then a "Defaults" sidebar of magic numbers,
 * then xref / backlink lists. The renderer is pure — all state (e.g.
 * the audience filter toggle) is held by the page that hosts it.
 */

export interface EntryViewProps {
  index: RulebookIndex;
  chapter: Chapter;
  section: Section;
  entry: Entry;
  /** Map for resolving inline `[label](entry-id)` links. */
  entryHrefs: Map<string, string>;
}

const kindLabels: Record<EntryKind, string> = {
  mechanic: "Mechanic",
  catalog: "Catalog",
  workflow: "Workflow",
  concept: "Concept",
  example: "Example",
};

const audienceLabels: Record<Audience, string> = {
  player: "Player",
  gm: "GM",
  both: "Player + GM",
};

export function EntryView({ index, chapter, section, entry, entryHrefs }: EntryViewProps) {
  const backlinks = backlinksTo(index, entry.id);
  const { matches } = useRulebookFilter();
  const offAudience = !matches(entry.audience);

  return (
    <article className="mx-auto max-w-3xl space-y-6 p-6">
      {offAudience && <OffAudienceBanner entryAudience={entry.audience} />}

      {/* Header */}
      <header className="space-y-3 border-b-2 border-(--foreground-muted)/20 pb-4">
        <div className="font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--foreground-muted)">
          {chapter.number}. {chapter.title}
          {section.title !== chapter.title && <> · {section.title}</>}
        </div>
        <h1 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
          {entry.title}
        </h1>
        <div className="flex flex-wrap gap-2 text-[length:var(--typo-caption)]">
          <Badge>{kindLabels[entry.kind]}</Badge>
          <Badge tone="muted">{audienceLabels[entry.audience]}</Badge>
          {entry.surfaceInQuickStart && <Badge tone="accent">Quick start</Badge>}
          {entry.tags?.map((tag) => (
            <Badge key={tag} tone="muted">
              #{tag}
            </Badge>
          ))}
        </div>
      </header>

      {/* Summary */}
      <p className="font-pixel text-[length:var(--typo-body)] leading-relaxed text-(--foreground)/90">
        <InlineMarkdown text={entry.summary} entryHrefs={entryHrefs} />
      </p>

      {/* Body */}
      {entry.body.length > 0 && (
        <div className="space-y-4">
          {entry.body.map((block, i) => (
            <ContentBlockView key={i} block={block} entryHrefs={entryHrefs} />
          ))}
        </div>
      )}

      {/* Examples */}
      {entry.examples && entry.examples.length > 0 && (
        <section className="space-y-3 border-t-2 border-(--foreground-muted)/20 pt-4">
          <h2 className="font-pixel text-[length:var(--typo-subhead)] uppercase tracking-wider text-(--accent)">
            Examples
          </h2>
          {entry.examples.map((example, i) => (
            <div
              key={i}
              className="border-l-4 border-(--foreground-muted)/40 bg-(--surface)/40 p-3"
            >
              <h3 className="mb-1 font-pixel text-[length:var(--typo-body)] font-semibold text-(--foreground)">
                {example.title}
              </h3>
              <p className="font-pixel text-[length:var(--typo-body)] leading-relaxed text-(--foreground)/90">
                <InlineMarkdown text={example.scenario} entryHrefs={entryHrefs} />
              </p>
              {(example.inputs || example.expectedOutputs) && (
                <pre className="mt-2 overflow-x-auto bg-(--surface) p-2 font-mono text-[length:var(--typo-caption)] text-(--foreground)/80">
                  {JSON.stringify(
                    {
                      ...(example.inputs ? { in: example.inputs } : {}),
                      ...(example.expectedOutputs ? { out: example.expectedOutputs } : {}),
                    },
                    null,
                    2
                  )}
                </pre>
              )}
              {example.commentary && (
                <p className="mt-2 font-pixel text-[length:var(--typo-caption)] italic text-(--foreground-muted)">
                  <InlineMarkdown text={example.commentary} entryHrefs={entryHrefs} />
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Defaults sidebar (rendered inline below body — keeps page single-column) */}
      {entry.numbers && entry.numbers.length > 0 && (
        <section className="space-y-2 border-2 border-(--foreground-muted)/30 bg-(--surface)/40 p-3">
          <h2 className="font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--accent)">
            Defaults
          </h2>
          <dl className="space-y-1 font-pixel text-[length:var(--typo-body)]">
            {entry.numbers.map((num, i) => (
              <div key={i} className="flex flex-wrap items-baseline gap-2">
                <dt className="text-(--foreground)/80">{num.name}</dt>
                <dd className="font-mono text-(--accent)">
                  {num.value === null ? "null" : String(num.value)}
                </dd>
                <span className="text-[length:var(--typo-caption)] text-(--foreground-muted)">
                  ({num.source})
                </span>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Extensibility */}
      <ExtensibilityCard entry={entry} />

      {/* Cross-references */}
      {entry.xref && entry.xref.length > 0 && (
        <ReferenceList title="See also" entryIds={entry.xref} index={index} />
      )}
      {backlinks.length > 0 && (
        <ReferenceList
          title="Referenced by"
          entryIds={backlinks.map((b) => b.entry.id)}
          index={index}
        />
      )}

      {/* Canonical source */}
      {entry.canonicalSource && entry.canonicalSource.length > 0 && (
        <footer className="border-t-2 border-(--foreground-muted)/20 pt-3">
          <h2 className="mb-1 font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--foreground-muted)">
            Canonical source
          </h2>
          <ul className="space-y-0.5 font-mono text-[length:var(--typo-caption)] text-(--foreground-muted)">
            {entry.canonicalSource.map((ref, i) => (
              <li key={i}>
                {ref.file}
                {ref.line !== undefined && `:${ref.line}`}
              </li>
            ))}
          </ul>
        </footer>
      )}
    </article>
  );
}

/**
 * OffAudienceBanner — surfaces when a user lands on an entry that
 * doesn't match their current audience filter. Common case: someone
 * follows a deep link to a GM-only entry while in player view. The
 * "switch view" action flips the filter to `both` so the entry stops
 * being dimmed in the nav rail going forward.
 */
function OffAudienceBanner({ entryAudience }: { entryAudience: Audience }) {
  const { setAudience } = useRulebookFilter();
  const targetLabel =
    entryAudience === "gm" ? "the GM" : entryAudience === "player" ? "players" : "everyone";
  return (
    <aside
      role="note"
      className="flex items-start gap-3 border-2 border-(--accent)/40 bg-(--accent)/5 p-3"
    >
      <Icon name="ui-info" size="xs" aria-hidden className="mt-0.5 text-(--accent)" />
      <div className="flex-1 font-pixel text-[length:var(--typo-caption)] text-(--foreground)/80">
        This entry is for <span className="text-(--foreground)">{targetLabel}</span>. It's outside
        your current view filter.
      </div>
      <button
        type="button"
        onClick={() => setAudience("both")}
        className="flex-shrink-0 border border-(--accent) bg-(--accent)/10 px-2 py-0.5 font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--accent) transition-none hover:bg-(--accent) hover:text-(--accent-foreground) focus:outline-none focus-visible:ring-1 focus-visible:ring-(--accent) focus-visible:ring-offset-1"
      >
        Show all
      </button>
    </aside>
  );
}

function Badge({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "muted" | "accent";
}) {
  const toneClass =
    tone === "accent"
      ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
      : tone === "muted"
        ? "border-(--foreground-muted)/40 text-(--foreground-muted)"
        : "border-(--primary)/60 bg-(--primary)/10 text-(--primary)";
  return (
    <span className={`border px-2 py-0.5 font-pixel uppercase tracking-wider ${toneClass}`}>
      {children}
    </span>
  );
}

function ExtensibilityCard({ entry }: { entry: Entry }) {
  if (entry.extensibility.kind === "fixed") {
    return (
      <aside className="flex items-start gap-3 border-2 border-(--foreground-muted)/20 bg-(--surface)/30 p-3">
        <Icon name="ui-lock" size="xs" aria-hidden className="mt-0.5 text-(--foreground-muted)" />
        <div className="font-pixel text-[length:var(--typo-caption)]">
          <div className="text-(--foreground)/80">Engine-fixed</div>
          {entry.extensibility.reason && (
            <div className="text-(--foreground-muted)">{entry.extensibility.reason}</div>
          )}
        </div>
      </aside>
    );
  }
  return (
    <aside className="flex items-start gap-3 border-2 border-(--accent)/40 bg-(--accent)/5 p-3">
      <Icon name="ui-unlock" size="xs" aria-hidden className="mt-0.5 text-(--accent)" />
      <div className="font-pixel text-[length:var(--typo-caption)] space-y-0.5">
        <div className="text-(--foreground)">
          World-overridable
          {!entry.extensibility.fullySupported && (
            <span className="ml-2 text-(--warning)">(partial)</span>
          )}
        </div>
        <code className="block font-mono text-(--accent)">{entry.extensibility.configPath}</code>
        {entry.extensibility.notes && (
          <div className="text-(--foreground-muted)">{entry.extensibility.notes}</div>
        )}
      </div>
    </aside>
  );
}

function ReferenceList({
  title,
  entryIds,
  index,
}: {
  title: string;
  entryIds: string[];
  index: RulebookIndex;
}) {
  // Resolve each id; skip any that don't exist (validator catches these,
  // but be defensive).
  const resolved = entryIds.flatMap((id) => {
    const loc = index.entries.get(id);
    return loc ? [loc] : [];
  });
  if (resolved.length === 0) return null;

  return (
    <section className="space-y-1.5">
      <h2 className="font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--accent)">
        {title}
      </h2>
      <ul className="space-y-1 font-pixel text-[length:var(--typo-body)]">
        {resolved.map(({ chapter, entry }) => (
          <li key={entry.id}>
            <Link
              href={entryHref(chapter.id, entry.id)}
              className="text-(--accent) underline decoration-(--accent)/40 underline-offset-2 hover:text-(--primary)"
            >
              {entry.title}
            </Link>
            <span className="ml-2 text-(--foreground-muted) text-[length:var(--typo-caption)]">
              {chapter.number}. {chapter.title}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
