"use client";

import type { ReactNode } from "react";
import type { Rulebook } from "@mythxengine/rulebook";
import { AppShell, AppBar } from "@/components/layouts";
import { AudienceToggle } from "./AudienceToggle";
import { RulebookFilterProvider } from "./RulebookFilterContext";
import { RulebookNav } from "./RulebookNav";
import { SearchBar } from "./SearchBar";

/**
 * RulebookShell — the outer chrome shared by every rulebook page.
 *
 * Renders an AppShell with an AppBar (breadcrumb + actions slot) and
 * a two-pane body: the chapter/entry nav rail on the left, and the
 * page-specific content on the right.
 *
 * Wraps children in `RulebookFilterProvider` so all rulebook routes
 * share audience-filter state. The AppBar's actions slot hosts the
 * search bar and the audience toggle; pages can append their own
 * actions via the `actions` prop.
 */

export interface RulebookShellProps {
  rulebook: Rulebook;
  /** Currently active chapter id, if on a chapter or entry page. */
  currentChapterId?: string;
  /** Currently active entry id, if on an entry page. */
  currentEntryId?: string;
  /** Breadcrumb segments — passed straight through to AppBar. */
  breadcrumbs: { label: string; href?: string }[];
  /** Optional page-specific actions, rendered to the right of the toggle. */
  actions?: ReactNode;
  /** Page-specific main-content. */
  children: ReactNode;
}

export function RulebookShell({
  rulebook,
  currentChapterId,
  currentEntryId,
  breadcrumbs,
  actions,
  children,
}: RulebookShellProps) {
  return (
    <RulebookFilterProvider>
      <AppShell withSettings>
        <div className="flex h-full flex-col overflow-hidden">
          <AppBar
            breadcrumbs={breadcrumbs}
            actions={
              <>
                <SearchBar rulebook={rulebook} />
                <AudienceToggle />
                {actions}
              </>
            }
          />
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <aside className="hidden w-72 flex-shrink-0 md:block">
              <RulebookNav
                rulebook={rulebook}
                currentChapterId={currentChapterId}
                currentEntryId={currentEntryId}
              />
            </aside>
            <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
          </div>
        </div>
      </AppShell>
    </RulebookFilterProvider>
  );
}
