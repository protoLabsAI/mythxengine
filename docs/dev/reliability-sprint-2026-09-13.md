# Gameplay and media reliability sprint

Proposed 2026-09-13 from all 49 open GitHub issues, their comments, three open
PRs, and 13 open Beads records. GitHub main was `5b77ab66`; source checks used
`14aa2944`, the audit branch containing that main plus the two audit reports.
This is planning and source review; no implementation or live acceptance was
performed. Scores and estimates below are planning judgments.

## Active delivery update — 2026-09-14

The sections below preserve the original 49-issue planning snapshot and its
two-engineer capacity recommendation. After that snapshot, the user selected
reliability first and explicitly expanded the authorized delivery scope to
include the reliability follow-ups and existing pull requests. That direction
supersedes “commit to seven” and “stretch/next sprint” as execution guidance;
the original estimates remain useful only as historical planning context.

The active delivery set is:

- the original setup, gameplay identity, snapshot, and ordered media work;
- scene-art settlement, gameplay image identity, cancellable image jobs,
  dialog focus, responsive frame layout, provenance, offline baking, dialogue
  portraits, broken-image recovery, and name-suggestion reliability;
- the reliability runtime sequence #664 → #665 → #713, coordinated with #711;
- ownership of existing PRs #733, #686, and #687 through their automated and
  human acceptance gates.

Implementation PRs are intentionally stacked where one contract depends on
another. The Beads epic `mythxengine-14` and its children carry the current
exact heads, review results, dependency gates, and human acceptance status.
Native provider rollout beyond the existing PRs remains outside this
reliability delivery set.

As of the current delivery pass, the implementation queue is reviewable and
split by its remaining gate:

| Gate                             | Pull requests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Current state                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository collaborator approval | [#753](https://github.com/protoLabsAI/mythxengine/pull/753), [#754](https://github.com/protoLabsAI/mythxengine/pull/754), [#755](https://github.com/protoLabsAI/mythxengine/pull/755), [#757](https://github.com/protoLabsAI/mythxengine/pull/757), [#770](https://github.com/protoLabsAI/mythxengine/pull/770), [#771](https://github.com/protoLabsAI/mythxengine/pull/771)                                                                                                                                                                                        | Exact-head automated and independent reviews pass; each is ready with squash auto-merge armed.                                                                                                                                                                                                                                                  |
| Dependency-ordered stack         | [#756](https://github.com/protoLabsAI/mythxengine/pull/756), [#758](https://github.com/protoLabsAI/mythxengine/pull/758), [#759](https://github.com/protoLabsAI/mythxengine/pull/759), [#760](https://github.com/protoLabsAI/mythxengine/pull/760), [#763](https://github.com/protoLabsAI/mythxengine/pull/763), [#765](https://github.com/protoLabsAI/mythxengine/pull/765), [#767](https://github.com/protoLabsAI/mythxengine/pull/767), [#768](https://github.com/protoLabsAI/mythxengine/pull/768), [#772](https://github.com/protoLabsAI/mythxengine/pull/772) | Reviewed child commits remain draft until their bases merge and they can be rebased and reverified.                                                                                                                                                                                                                                             |
| Human acceptance                 | [#733](https://github.com/protoLabsAI/mythxengine/pull/733), [#686](https://github.com/protoLabsAI/mythxengine/pull/686), [#687](https://github.com/protoLabsAI/mythxengine/pull/687), [#761](https://github.com/protoLabsAI/mythxengine/pull/761), [#769](https://github.com/protoLabsAI/mythxengine/pull/769), [#774](https://github.com/protoLabsAI/mythxengine/pull/774), [#775](https://github.com/protoLabsAI/mythxengine/pull/775)                                                                                                                           | Required GitHub CI, source, full, and applicable browser or native synthetic gates pass. #687 still displays failed QA panel and protoReview conclusions; its disputed reviews were dismissed with recorded reasons, and the built-macOS gate remains. All stay draft for the interaction, visual, or built-macOS checks in their descriptions. |

The tracking PR [#773](https://github.com/protoLabsAI/mythxengine/pull/773)
remains draft while those external gates are open. Its Beads export is the
durable exact-head and review ledger for this delivery set.

## Recommended outcome and capacity

A player can finish setup, buy the selected item, target enemies during mixed
combat/dialogue turns, and approve or discard art without losing saved state,
accepted images, or history.

Assume two engineers for ten working days: 20 person-days, with at most 14
allocated to delivery and six reserved for combined integration, review,
desktop/browser acceptance, and unexpected work. These are provisional estimates,
not a staffing commitment or calendar deadline. Owners below are roles, not
GitHub assignments. No issue currently has a GitHub assignee.

Commit to the seven work items below. Keep one implementation PR per owner in
flight; review existing PR #733 first. The three media issues form one outcome,
so agree the manifest/asset/resolver contracts before implementation and land
their storage changes in order. Other work can use fixtures against that contract.

1. **Setup acceptance — [#714](https://github.com/protoLabsAI/mythxengine/issues/714), existing [PR #733](https://github.com/protoLabsAI/mythxengine/pull/733).**
   Gameplay owner; budget one day for review/rebase/repair, not a rewrite.
   Verify required setup responses, retained selections, retry after partial
   success without duplicates, and actual submitted browser payloads. Human
   setup/error review remains outstanding. If review exposes larger work, replan.
2. **Shop identity — `mythxengine-1`.** Gameplay owner; budget 0.5 day.
   Preserve the real `itemId` from `browse_shop` through the frame and purchase
   intent. Exercise the real tool-to-frame-to-purchase path in a regression test.
3. **Combat visibility — `mythxengine-2`.** Gameplay owner; budget 1.5 days.
   Define scene precedence from final authoritative state. Mixed dialogue/shop/
   combat tool sequences must leave active enemies targetable; cover both orders
   and the transition out of combat. This differs from phase tool policy #711.
4. **Session snapshot safety — [#736](https://github.com/protoLabsAI/mythxengine/issues/736).**
   Gameplay/storage owner; budget two days. Reject stale copied snapshots while
   preserving legitimate shared-object tool saves; move push writes to `mutate()`.
   Cover clone/spread/rebuilt snapshots, interleaved saves, and push. A WeakMap
   alone does not carry revision identity through arbitrary copies: define and
   test the caller contract before choosing the mechanism. Update revision docs.
5. **Media write safety — [#747](https://github.com/protoLabsAI/mythxengine/issues/747), `mythxengine-8`.**
   Media owner; budget two days. Coordinate manifest transactions by storage root
   and world/session identity across managers; pin supported process boundaries.
   Concurrent saves and mixed replace/promote/discard/delete must preserve
   unrelated entries and valid references. Use deterministic filesystem races.
6. **Immutable image assets — [#745](https://github.com/protoLabsAI/mythxengine/issues/745), `mythxengine-6`.**
   Media owner; budget three days; land after #747. Unique asset URLs must not
   depend on provider seeds. Preview/discard cannot modify accepted bytes;
   promotion must preserve images referenced by history. Test repeated seed-0
   generations, byte identity, discard/promotion, historical reads, and caching.
7. **Canonical accepted-image reads — [#746](https://github.com/protoLabsAI/mythxengine/issues/746), `mythxengine-7`.**
   Media owner; budget two days; land after #745. Share accepted-override-first
   resolution across entity lists, archetypes/character setup, and frame projection.
   Pending art belongs only in preview reads. Test approval/discard and refetch/
   reload both with bundled art and without it.

The estimate totals **12 person-days**, leaving two of the 14 delivery days for
estimate variation. The media sequence uses seven days; gameplay/storage uses
five. Agree contracts on day one, integrate each PR as it lands, and aim to spend
the last three days on combined acceptance and fixes.

With only one engineer, split this into two sprints: first #747 → #745 plus
#736 and the shop fix (7.5 delivery days), then #746, combat precedence and setup
acceptance. Do not label the full reliability outcome complete after that first
partial sprint. If multi-process support expands #747 or retention expands #745,
re-estimate before adding work; do not cut their data-integrity acceptance checks.

## Stretch and next sprint

Pull stretch only after the committed behavior passes combined acceptance:

- **`mythxengine-4`: broken scene-image fallback** (about 0.5–1 day). Show a
  recoverable fallback on HTTP/decode failure without blocking narration or
  starting an unbounded retry loop. It mitigates old broken URLs while asset
  lifecycle fixes prevent new ones.
- **[#750](https://github.com/protoLabsAI/mythxengine/issues/750): offline bake contracts**
  (about one day). Explicit provider configuration and parsed schema defaults;
  smoke both scripts with mocked providers, including absent configuration.

Next reliability batch: #737 after #736, then #749 with `mythxengine-3` against
the new resolver, #748 job lifecycle, #738 dialog focus, and #715 responsive layout.
These remain separate from #746's accepted-image selection acceptance. #751
metadata/provenance follows the asset and provider contracts.

Plan #664 → #665 → the authoritative recovery part of #713 as the next larger
runtime sequence. Initial-load errors and safe reconnect UI in #713 can be scoped
earlier, but they do not complete the durable uncertain-turn guarantee. Do not
replay mutating turns automatically. #664 can start now: its stated dependency
#653 is complete; desktop bootstrap is not a prerequisite. Schedule #711's
executor changes against that extraction rather than changing the same seam
independently. #577 still needs a pre-roll pause design; its suggested-action
producer already shipped.

## Existing PRs and native-provider critical path

Live GitHub state at planning time supersedes older handoff descriptions:

- **[PR #733](https://github.com/protoLabsAI/mythxengine/pull/733):** draft,
  merge state CLEAN; Build & Quality, Security Audit and Cloudflare checks pass.
  Human #714 interaction review is still required. No QA panel check is listed.
- **[PR #686](https://github.com/protoLabsAI/mythxengine/pull/686), #680:**
  not draft, CLEAN; listed checks including QA pass. Built-app startup/error
  acceptance is outstanding. Review readiness does not establish that acceptance.
- **[PR #687](https://github.com/protoLabsAI/mythxengine/pull/687), #681:**
  not draft, UNSTABLE; Build & Quality and Security Audit pass, QA fails, and
  the QA review requests changes. It contains #686's prerequisite work. Review
  flags occupied-port recovery, removed sidecar diagnostics, and a no-op callback.
  Resolve the findings while preserving the issue's owned-process restriction;
  restoring kill-any-listener behavior would violate #680. Rebase and recheck
  after #686. Pairing/setup acceptance and trusted resolver/discovery remain open;
  merging this control-only PR does not finish #681 or #655.

Native providers remain a separate outcome-scoped milestone, not extra work
silently added to this sprint. If a dedicated native owner is available, prioritize
#686/#687 review and remaining #655/#681 registry/discovery work, plus real
isolation proof #656 and #660. The existing fixture/preflight groundwork does
not close those proof issues.

The remaining dependency paths are:

- Claude: #656 → #657 → #658.
- Codex: #660 → #661.
- GM: #664 → #665 → #666, with a verified guarded runner also required for #666.
- World generation: #668 → #669, with verified text runner and shared scheduler.
- AI players: #667 needs a verified text/structured runner and shared scheduler.
- Onboarding: #662 depends on completed bootstrap; fixture work can precede it.
  #663 additionally requires both runners and role parity. #671 integrates safe
  errors as those roles/UI land. #651 is final actual desktop/provider acceptance.

Already merged prerequisites include #653, #654, #659, #670, #673 and #679.
Parents #641, #645–#650 and #655 are tracking rollups: do not add their estimates
to child estimates. Keep both providers' live acceptance in scope for the native
milestone; no native activation is claimed by this reliability sprint.

## Acceptance and release decision

- Relevant regressions pass through actual storage/tools/executor boundaries
  with isolated data and mocked models/images. UI-only fixtures cannot prove
  purchase identity, persistence, or file retention.
- Run the repository's build, typecheck, test and lint gates on the combined
  result, changed-file Prettier, and the blocking production audit. The prior
  handoff's command is `pnpm turbo build typecheck test lint --concurrency=2 --force`
  plus `pnpm audit --prod`. Native launcher changes additionally need their
  Node 22/Bun/Rust checks and packaged-app acceptance.
- Browser acceptance covers a bundled and a generated world: setup, shop,
  mixed combat/dialogue, image preview/discard/approve, and reload/history.
  Exercise unavailable image-provider behavior as well as mocked successful art.
- Drive one push in the built app and record keyboard focus, background
  interaction blocking, and Escape behavior. The prior #718 handoff reports
  that human acceptance still outstanding; automated coverage is not that record.
- Close implementation issues only after their acceptance is complete. Keep
  human review and QA evidence explicit. Recommend a desktop release decision
  after these checks; this planning pass does not cut a release.

## Complete GitHub triage

Every open GitHub issue appears once below. V = value, E = effort, each 1–5;
priority is V/E, descending within each bucket, with ties resolved by dependencies
and existing work. Risk is a flag, not a penalty. Signals after each score explain
value, scope and risk. Estimates reflect remaining scope, including comments about
already shipped portions. Parent rollups are scored for orientation only.

### Do next

- [#714](https://github.com/protoLabsAI/mythxengine/issues/714) Setup failures — V4/E2 · Med · user flow; existing PR; retry state.
- [#750](https://github.com/protoLabsAI/mythxengine/issues/750) Offline bake — V4/E2 · Med · broken scripts; two callers; provider contract.
- [#739](https://github.com/protoLabsAI/mythxengine/issues/739) Name requests — V3/E2 · Low · wizard errors; local hook/route; isolated.
- [#738](https://github.com/protoLabsAI/mythxengine/issues/738) Dialog focus — V4/E3 · Med · inaccessible modals; shared primitive; browser review.
- [#715](https://github.com/protoLabsAI/mythxengine/issues/715) Frame sizing — V4/E3 · Med · clipped actions; responsive scenes; visual review.
- [#749](https://github.com/protoLabsAI/mythxengine/issues/749) Image subjects — V4/E3 · Med · wrong portraits; several helpers; identity/scope.
- [#737](https://github.com/protoLabsAI/mythxengine/issues/737) Pending art — V4/E3 · Med · stuck slots; push/events/cooldown; async races.
- [#751](https://github.com/protoLabsAI/mythxengine/issues/751) Image metadata — V3/E3 · Med · misleading controls; protocol/UI/storage; round trips.
- [#712](https://github.com/protoLabsAI/mythxengine/issues/712) Terminal telemetry — V3/E3 · Med · incomplete spans; route/policy/tests; lifecycle.
- [#709](https://github.com/protoLabsAI/mythxengine/issues/709) Harness isolation — V3/E3 · Med · false passes; RNG/CLI/storage; test infrastructure.
- [#579](https://github.com/protoLabsAI/mythxengine/issues/579) Clock reveal — V3/E3 · Med · reveal clarity; overlay/event wiring; hidden-state UX.
- [#580](https://github.com/protoLabsAI/mythxengine/issues/580) Leads/stress — V3/E3 · Med · discoverability; journal/cards/animation; frame UI.

### High value, handle with care

- [#680](https://github.com/protoLabsAI/mythxengine/issues/680) Desktop readiness — V5/E2 · High · unlocks bootstrap; PR ready; process ownership.
- [#736](https://github.com/protoLabsAI/mythxengine/issues/736) Stale snapshots — V5/E3 · High · lost saves; snapshot contract/push; shared storage.
- [#747](https://github.com/protoLabsAI/mythxengine/issues/747) Manifest races — V5/E3 · High · lost media; managers/process scope; concurrent writes.
- [#746](https://github.com/protoLabsAI/mythxengine/issues/746) Accepted art — V5/E3 · High · P1 reader consistency; shared resolver; all image consumers.
- [#711](https://github.com/protoLabsAI/mythxengine/issues/711) Phase policy — V4/E3 · High · unavailable combat tools; step policy; agent loop.
- [#745](https://github.com/protoLabsAI/mythxengine/issues/745) Immutable assets — V5/E4 · High · destroyed art; lifecycle/history; irreversible deletes.
- [#681](https://github.com/protoLabsAI/mythxengine/issues/681) Bootstrap/registry — V5/E4 · High · runner prerequisite; PR plus missing resolver; authority.
- [#664](https://github.com/protoLabsAI/mythxengine/issues/664) GM port — V5/E4 · High · unlocks ledger/native; executor extraction; API parity.
- [#668](https://github.com/protoLabsAI/mythxengine/issues/668) Text seam — V5/E4 · High · unlocks worldgen; 13 calls/checkpoints; generation core.
- [#655](https://github.com/protoLabsAI/mythxengine/issues/655) Local auth parent — V5/E4 · High · shared prerequisite; child rollup; host authority.
- [#645](https://github.com/protoLabsAI/mythxengine/issues/645) Foundation parent — V5/E4 · High · unlocks runners; remaining bootstrap; trust boundary.
- [#665](https://github.com/protoLabsAI/mythxengine/issues/665) Request ledger — V5/E5 · High · duplicate mutations; durable recovery; turn ownership.
- [#656](https://github.com/protoLabsAI/mythxengine/issues/656) Claude proof — V5/E5 · High · blocks activation; real isolation unresolved; runtime access.
- [#660](https://github.com/protoLabsAI/mythxengine/issues/660) Codex proof — V5/E5 · High · blocks activation; sandbox/login proof; runtime access.
- [#646](https://github.com/protoLabsAI/mythxengine/issues/646) Claude parent — V5/E5 · High · required native choice; runner/tool rollup; isolation.
- [#647](https://github.com/protoLabsAI/mythxengine/issues/647) Codex parent — V5/E5 · High · required native choice; runner/tool rollup; isolation.
- [#649](https://github.com/protoLabsAI/mythxengine/issues/649) GM parent — V5/E5 · High · recovery/native; port/ledger/role rollup; saved turns.
- [#641](https://github.com/protoLabsAI/mythxengine/issues/641) Native epic — V5/E5 · High · first-class providers; multi-phase rollup; local execution.
- [#651](https://github.com/protoLabsAI/mythxengine/issues/651) Native acceptance — V5/E5 · High · release gate; both runtimes/platforms; live verification.
- [#657](https://github.com/protoLabsAI/mythxengine/issues/657) Claude launcher — V4/E4 · High · native text; lifecycle/schema; process cleanup.
- [#658](https://github.com/protoLabsAI/mythxengine/issues/658) Claude MCP — V4/E4 · High · guarded game tools; scoped bridge; authorization.
- [#661](https://github.com/protoLabsAI/mythxengine/issues/661) Codex tools — V4/E4 · High · native game tools; schema/dispatch; identity/deduplication.
- [#666](https://github.com/protoLabsAI/mythxengine/issues/666) Native GM — V4/E4 · High · playable native turns; both runtimes; persistence parity.
- [#669](https://github.com/protoLabsAI/mythxengine/issues/669) Native worldgen — V4/E4 · High · full world creation; runner/checkpoints; resume/cancel.
- [#663](https://github.com/protoLabsAI/mythxengine/issues/663) Defaults/reconnect — V4/E4 · High · usable provider switch; role/auth changes; existing selections.
- [#638](https://github.com/protoLabsAI/mythxengine/issues/638) Upstream constraints — V3/E3 · High · maintenance debt; dependency validation; release/security.
- [#648](https://github.com/protoLabsAI/mythxengine/issues/648) Onboarding parent — V4/E5 · High · first-run usability; UI/defaults rollup; auth transition.
- [#650](https://github.com/protoLabsAI/mythxengine/issues/650) Player/worldgen parent — V4/E5 · High · native role parity; three-child rollup; checkpoints.
- [#577](https://github.com/protoLabsAI/mythxengine/issues/577) Stakes confirmation — V4/E5 · High · pre-roll agency; pause protocol design; turn semantics.

### Big bets — plan first

- [#748](https://github.com/protoLabsAI/mythxengine/issues/748) Image jobs — V4/E4 · Med · cancel lies; deadlines/status persistence; async races.
- [#713](https://github.com/protoLabsAI/mythxengine/issues/713) Turn recovery — V4/E4 · Med · stale/disconnected play; UI plus ledger; uncertain outcomes.
- [#662](https://github.com/protoLabsAI/mythxengine/issues/662) Provider cards — V4/E4 · Med · first-run choice; status/verification flows; human UX.
- [#667](https://github.com/protoLabsAI/mythxengine/issues/667) Native AI player — V4/E4 · Med · role parity; two paths/both providers; decision fallback.
- [#671](https://github.com/protoLabsAI/mythxengine/issues/671) Safe errors — V4/E4 · Med · actionable failures; routes/roles/UI; category consistency.

### Fill-in

- [#695](https://github.com/protoLabsAI/mythxengine/issues/695) Menu logo — V1/E1 · Low · cosmetic clipping; local responsive size; reversible.

### Reconsider / defer

- [#752](https://github.com/protoLabsAI/mythxengine/issues/752) Python bridge — V2/E4 · Med · optional path; retain-or-retire decision; obsolete persistence.
- [#698](https://github.com/protoLabsAI/mythxengine/issues/698) Hosted demo — V2/E5 · High · exploratory audience; research/auth/quota scope; multi-user exposure.

For #752, a retirement decision could reduce effort substantially; no decision is
assumed here. #698 is research-only and not part of desktop delivery. #638 stays
on watch rather than becoming an unrelated dependency refresh. Risk does not
lower priority numerically; sprint selection additionally accounts for readiness,
dependencies, capacity, and the chosen player outcome.

## Beads reconciliation and follow-up

Eight of 13 Beads records mirror GitHub #745–#752 (respectively
`mythxengine-6` through `mythxengine-13`); count each only once. Five records have
no corresponding open GitHub issue in this snapshot, so the combined backlog is
**54 distinct tracked items**, including GitHub rollups:

- `mythxengine-1` Shop IDs — V4/E2 · Med · broken purchases; localized projection; tool/UI identity. **Committed.**
- `mythxengine-2` Combat precedence — V4/E3 · High · hidden targeting; mixed-tool state; core projection. **Committed.**
- `mythxengine-3` Dialogue portraits — V4/E3 · Med · wrong/missing actor; tool/media lookup; session scope. **Next batch with #749.**
- `mythxengine-4` Broken image fallback — V4/E2 · Low · broken viewport; local error state; easy to verify. **Stretch.**
- `mythxengine-5` Frame capabilities — V3/E5 · Med · richer play; image/rest scope undecided; contract expansion. **Needs scope before scheduling.**

Current AGENTS.md requires Beads; `bd onboard`, `bd ready`, and `bd list` work
with this checkout's JSONL/no-db configuration. Older handoff claims that Beads
is retired or unavailable are historical. Existing issues already track all
implementation follow-up named here; none are closed by planning. GitHub labels,
assignees, milestones, comments and issue states were not changed.

Sources: [terminal/game-flow audit](../terminal-flow-image-audit.md),
[image pipeline audit](../image-generation-rendering-audit.md),
[previous handoff](../../handoffs/037-reliability-pass-and-sprint-handoff.md),
[native provider plan](./local-provider-sprint.md), and the individual live
GitHub issues/PRs linked above. The image audit's loss/overwrite reproductions
were prior isolated experiments; this planning session source-checked the relevant
contracts but did not rerun those experiments.
