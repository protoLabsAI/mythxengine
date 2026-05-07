import { notFound } from "next/navigation";
import { buildRulebookIndex, rulebook } from "@mythxengine/rulebook";
import { ChapterView, RulebookShell } from "@/components/rulebook";

/**
 * Chapter page — `/rulebook/[chapterId]`.
 *
 * Renders the chapter index (sections + entry summaries). 404s on an
 * unknown chapter id; the rulebook is the source of truth.
 */
export default async function RulebookChapterPage({
  params,
}: {
  params: Promise<{ chapterId: string }>;
}) {
  const { chapterId } = await params;
  const index = buildRulebookIndex(rulebook);
  const chapter = index.chapters.get(chapterId);

  if (!chapter) {
    notFound();
  }

  return (
    <RulebookShell
      rulebook={rulebook}
      currentChapterId={chapter.id}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Rulebook", href: "/rulebook" },
        { label: `${chapter.number}. ${chapter.title}` },
      ]}
    >
      <ChapterView chapter={chapter} />
    </RulebookShell>
  );
}

export function generateStaticParams() {
  return rulebook.chapters.map((chapter) => ({ chapterId: chapter.id }));
}
