import { notFound } from "next/navigation";
import { buildRulebookIndex, rulebook } from "@mythxengine/rulebook";
import { buildEntryHrefs, EntryView, RulebookShell } from "@/components/rulebook";

/**
 * Entry page — `/rulebook/[chapterId]/[entryId]`.
 *
 * The entry must live within the named chapter; mismatches 404 to
 * keep URLs canonical (an entry id is globally unique, but we still
 * require the URL to spell its chapter to keep deep links readable).
 */
export default async function RulebookEntryPage({
  params,
}: {
  params: Promise<{ chapterId: string; entryId: string }>;
}) {
  const { chapterId, entryId } = await params;
  const index = buildRulebookIndex(rulebook);
  const location = index.entries.get(entryId);

  if (!location || location.chapter.id !== chapterId) {
    notFound();
  }

  const { chapter, section, entry } = location;
  const entryHrefs = buildEntryHrefs(rulebook);

  return (
    <RulebookShell
      rulebook={rulebook}
      currentChapterId={chapter.id}
      currentEntryId={entry.id}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Rulebook", href: "/rulebook" },
        { label: `${chapter.number}. ${chapter.title}`, href: `/rulebook/${chapter.id}` },
        { label: entry.title },
      ]}
    >
      <EntryView
        index={index}
        chapter={chapter}
        section={section}
        entry={entry}
        entryHrefs={entryHrefs}
      />
    </RulebookShell>
  );
}

export function generateStaticParams() {
  const params: { chapterId: string; entryId: string }[] = [];
  for (const chapter of rulebook.chapters) {
    for (const section of chapter.sections) {
      for (const entry of section.entries) {
        params.push({ chapterId: chapter.id, entryId: entry.id });
      }
    }
  }
  return params;
}
