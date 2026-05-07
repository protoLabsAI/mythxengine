import { buildRulebookIndex, rulebook } from "@mythxengine/rulebook";
import { RulebookHome, RulebookShell } from "@/components/rulebook";

/**
 * Rulebook landing page — `/rulebook`.
 *
 * Server-component: builds the rulebook index once per request. The
 * shell + side-rail are rendered with no chapter selected; the main
 * content is the home / quick-start / TOC view.
 */
export default function RulebookIndexPage() {
  const index = buildRulebookIndex(rulebook);

  return (
    <RulebookShell
      rulebook={rulebook}
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Rulebook" }]}
    >
      <RulebookHome index={index} />
    </RulebookShell>
  );
}
