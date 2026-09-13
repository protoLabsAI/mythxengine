# Handoff 037 — Reliability pass and sprint handoff

**Date:** 2026-09-10
**Status:** work landed on `main`; the next sprint is scoped and ordered below
**Updated:** 2026-09-13 — #735 is done (#743); see §3 Lane A
**Supersedes:** GitHub issue #717 (the previous team's audit handoff, now closed)
**Does not supersede:** [036](./036-feb-vision-restoration.md), which remains the product plan of record

---

## TL;DR

- **23 PRs merged across two days.** The frame loop now works end to end on a fresh install: new game → turn 0 → play. `main` is at `041f8f34` and green, 55/55 tasks.
- **Every P1 from the audit handoff (#717) is closed.** The one exception is #665, the durable turn ledger, which is blocked on native S5a (#664). Start there.
- **Four human gates are open:** review **#733** (new-game setup failures, draft), review **#686/#687** (native desktop auth), **drive one push in the built app** (#718's modal merged without the acceptance #703 asked for), and **cut the desktop release**.
- **The QA panel (pr-reviewer-plugin) was down from about #724 until #741.** It is running again, but #725–#740 merged without its sign-off and it did not go back and review them. Details are in §4.
- **Read §6 before you debug anything.** Most of what went wrong this sprint looked like one problem and was another.

---

## 1. What landed

### Reliability (the #717 audit backlog)

| PR   | Closes | What                                                                                                         |
| ---- | ------ | ------------------------------------------------------------------------------------------------------------ |
| #704 | #700   | Frame turn/push admission: rejects overlapping and stale mutations (`expectedTurn`, `frameId`)               |
| #706 | #701   | `inventoryTools` registered at all; the skill-restore scanner reads the SDK v5 result shape                  |
| #705 | #702   | Harness fails incomplete and errored evals instead of exiting 0                                              |
| #718 | #703   | Frame client: one request at a time, keeps the player's intent when a turn fails, push modal traps focus     |
| #719 | #707   | Session **revisions**: revalidating reads, conditional writes, `create()` / `mutate()`, cascade invalidation |
| #720 | #708   | Harness validates complete SSE streams; every round's evidence is kept                                       |
| #721 | #708   | Frame-path scenario **goldens** through the real `runFrameTurn`                                              |

### Found in play, fixed before release

| PR   | What                                                                                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #723 | **Anthropic OAuth identity prefix.** Every `anthropic-oauth` request was failing; see §6.1. The health check now does a real completion. Fable capability regex fixed. |
| #724 | Frame loop **defaults on**. Every route into play goes through `sessionPlayHref()`; three routes had hardcoded `/solo/`                                                |
| #725 | Narration drops the model's tool-call preamble (`"Let me look up…"`)                                                                                                   |
| #726 | **Stops streaming the GM's reasoning.** It was leaking hidden clocks and NPC dispositions to the player                                                                |
| #727 | Beat types in instead of landing as a block after a silent wait; `ThinkingIndicator`                                                                                   |
| #740 | #727 follow-ups: stale docs, whitespace-handoff test                                                                                                                   |
| #728 | Test mock repair. `main` went red when #693 and #724 landed together                                                                                                   |

### The "Do next" batch (from the sprint triage)

| PR                  | Closes         | What                                                                                                                                              |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| #731                | #716           | **Release-blocking.** Failed scene art resolves to `none` instead of pulsing CONJURING forever                                                    |
| #729                | #699           | Forge submits the size and style you chose on first generation. The stale version also burned demo installs' free world                           |
| #732                | #694           | Escape defers to any open modal (GlyphKit `PixelDialog` is now `aria-modal`, minor bump)                                                          |
| #730                | #722           | One name-suggestion request per character, down from five                                                                                         |
| #734                | #710           | Frame memory beyond the 8-beat replay window, via the existing story-page seam                                                                    |
| #689 #691 #693 #644 | #688 #690 #692 | Previously approved PRs from the queue: Forge settings fit, Forge from the world picker, World Browser on the main menu, OAuth auto-detect preset |

---

## 2. State of the world

- **`main`:** `041f8f34`. Last full forced gate: 55/55 tasks, 0 cached. Web 1089, storage 228, tools 254 and agents 437 tests passing. `pnpm audit --prod` is clean.
- **Dev server:** `:3001`, served from `/Users/kj/dev/mythxengine-frame-contract` (branch `dev/main-verify` at `main`), against the **real** dataset (`RPG_MCP_DATA_DIR=/Users/kj/dev/mythxengine/data`). No frame-loop env var is set, so it proves the default. Stop it with `kill $(lsof -tiTCP:3001 -sTCP:LISTEN)`.
- **Database backups**, one taken before each migration touched the real db:
  - `~/mythx-db-backups/mythx-20260909-152015.db`: before #719 (`sessions.revision`)
  - `~/mythx-db-backups/mythx-20260910-174357-pre734.db`: before #734 (`story_pages` columns)
  - `~/mythx-db-backups/review-native-*.db`: the native review environment's database
- **Worktrees kept:**
  - `/Users/kj/dev/mythxengine`: KJ's primary checkout. It is still on `fix/claude-oauth-auto-detect`, which merged as #644. `git switch main` when convenient.
  - `/Users/kj/dev/mythxengine-frame-contract`: runs the dev server. Don't do feature work here, because switching branches changes what's being served.
  - `/Users/kj/dev/mythxengine-review-native`: the native-provider review environment for #686/#687. **Its `:3001` pairing session was stopped this sprint** so the fixed build could take that port. The worktree and branch are intact. Restart it on another port, or stop the main dev server first.
  - `/Users/kj/dev/mythxengine-wt-setup-failures`: #733, draft.
- **Tracker:** GitHub issues, 43 open. Beads was removed in June (#640, closed); don't recreate it.

---

## 3. The next sprint

Ordered by value ÷ effort, with risk flagged. The full triage and its reasoning are in the session thread; this is the version updated after what shipped.

### Lane A — finish the release (first)

1. **Review #733 / #714**, new-game setup failures (draft, human-gated by its issue). Its PR body has a failure-injection script for the browser. It was rebased onto #730; the PR comment explains the reconciliation.
2. ✅ **#735: scene art ignores the image-gen URL set in Settings. Done in #743.** Every image path now uses one config: scene art, portraits, item art, world images and entity images. It is persisted to `$RPG_MCP_DATA_DIR/imagegen-config.json` and read on every call, so a Settings change reaches the next image without a restart. Resolution order is the Settings URL, then `IMAGE_API_URL`, then `PIXELGEN_URL`.
   - **Behaviour change: there is no default host any more.** With nothing configured, image generation is off and frames show no art (entity images return 503 `IMAGE_GEN_UNAVAILABLE`). Anyone who relied on the old `ava:7863` default must set a URL once.
   - KJ's dev server on `:3001` now runs with `PIXELGEN_URL=http://ava:7863`. As of 2026-09-13, `ava`'s pixelgen reports `model_loaded: false` and `/generate` returns 500, so no art comes back from it until its model loads. That's on the `ava` side.
3. **Drive one push decision in the built app.** #718 (#703) merged on "merge everything" while its human acceptance was still pending, and nobody has confirmed triggering a push since. To test it: make a risky roll that lands partial or failure while the character has stress to spend. The push modal should hold keyboard focus, the game behind it should be inert, and Escape must not quietly accept the outcome. It is covered by `apps/web/scripts/check-frame-controls.mjs`, but that is not human acceptance.
4. **Cut the desktop release.** Confirm #733 and the push check are done or explicitly deferred first. #735 is done.

### Lane B — game quality (sprint body)

- **#713**: recover from failed loads, disconnects and uncertain turns. V4, and partly gated: authoritative recovery needs #665.
- **#715**: frame layout on short screens. The 768px frame clips on small laptops.
- **Feel, second halves:** #579 (`reveal_clock` set piece), #580 (LEAD card, stress burn-out), #577 (stakes-confirm for free text).
- **Follow-ups filed from this sprint's reviews:**
  - #737: scene-art edge cases (push after a restart, a process-global cool-down, silent storage failure)
  - #738: `PixelDialog` is `aria-modal` without a focus trap, and a held Escape still opens Settings
  - #739: wizard name suggestions (cancel abandoned keys, an error state that can never be reached)
- ⚠️ **#711**: refresh tool policy between agent steps. High risk: agent-loop hot path.

### Lane C — native providers (#641): parallel, human-gated, not player-visible

Done: S1a #653, S1b #654, S1d #673, S3a #659, Errors A #670.

1. **Land S1c:** human review of **#686**, then address **#687**'s requested changes. #687 is stacked on #686.
2. **#664 (S5a) first after that.** It is the only item that unblocks _both_ tracks: S5b **#665** (the durable turn ledger, the last open P1 from #717, and the thing #713's authoritative recovery needs) and S5c #666.
3. Runner critical paths: **#656** (S2a, Claude isolation) and **#660** (S3b, Codex isolation).
4. When there's capacity: #662 (S4a cards, fixtures first) and #668 (S6b LangGraph seam).

Everything else in the epic is blocked on those. **#663 (S4b)** retires the _raw_ OAuth connection in favour of the native runners; #723's identity middleware is the bridge until then.

### Not this sprint

#698 (Hugging Face Spaces demo, research only), #709 and #712 (harness and telemetry fill-ins), #695 (mobile logo), #638 (upstream watch item).

**Unfiled, and worth deciding on:** turn latency. Turns take 11–24s, which was the biggest felt problem in KJ's play sessions. #727 made the wait feel alive; it did not make it shorter.

---

## 4. QA panel outage (now recovered)

`pr-reviewer-plugin` stopped working partway through the sprint and came back on its own: it picked up this handoff's PR, #741, at 2026-09-11 05:36 UTC.

| PRs         | What happened                                                                           |
| ----------- | --------------------------------------------------------------------------------------- |
| up to #724  | Normal: a verdict, the `QA panel` check run, and approve-on-green promotion             |
| #725 – #727 | Verdicts posted as `COMMENTED` reviews with `promoted=false`: no check run, no approval |
| #728 – #740 | Nothing                                                                                 |
| #729 – #732 | Four `@vera review` summons got no reaction                                             |
| #741        | **Recovered.** The panel runs on push again                                             |

The merge policy doesn't require the panel (those PRs reported `CLEAN`), so merging continued. Every PR in the Do-next batch instead got an independent, lens-separated adversarial review, and in several cases the reviewer mutation-tested the fixes.

**#725–#740 have no panel sign-off, and the recovery did not go back to them.** If you want it on the record, the plugin's replay mode (v0.18.0) runs the panel against a pinned checkout and diff, which works for PRs that have already merged. Worth doing at least for #731 and #734, the two with the widest reach.

#727's panel verdict _did_ post, as a WARN with three confirmed findings, and it merged before anyone read them. #740 addresses two of them; the third is a behaviour note in §5.

The plugin README notes that summons vanish without any error if the GitHub App isn't subscribed to `issue_comment`. It exposes `GET /api/plugins/pr-reviewer/summon/health`, but reviews stopped entirely, so the problem is wider than summon events. A related plugin bug is filed as **pr-reviewer-plugin#113**: the panel reports PASS when the verifier received no findings payload at all.

---

## 5. Debts and caveats introduced this sprint

- **#736 is a gap in #719's own guarantee.** `save()` checks the revision held in the manager's **cache**, not the revision the caller read. A caller that saves a _copy_ of a session can still overwrite a same-process write made in between. The common tool path, which mutates the shared object, is safe. `push.ts` is not. The session-revisions doc overstates the guarantee until #736 lands.
- **Scene bands now wait for the reveal.** Dialogue, shop, rest and combat-target choices appear once the narration finishes typing, roughly 2s. That is a direct consequence of #727. Action chips aren't gated, and clicking the narration skips ahead.
- **#734's page lag.** A window is paged one turn after it fills, so a player moving faster than the summarizer can have the oldest beat missing for that one turn. Past the newest 16 pages, older ones leave the prompt but stay in the table; folding them into act-level summaries is future work. A window whose summary fails 3 times is given up for good.
- **Frames committed before #734 are never paged.** They carry no act tag, and under the greenfield rule there is no backfill.

---

## 6. Things that will bite you

### 6.1 A `rate_limit_error` on the OAuth path is not a rate limit

Anthropic's subscription path rejects any request whose **first system block** isn't `You are Claude Code, Anthropic's official CLI for Claude.` It rejects it as `HTTP 429 {"type":"error","error":{"type":"rate_limit_error","message":"Error"}}`. That body looks exactly like throttling, and waiting never helps.

#723 adds the prefix as model middleware (`apps/web/src/lib/claude-code-identity.ts`). Don't reword the string; a test pins it. Don't trust a model-list health check for OAuth either: `/v1/models` is ungated. The misdiagnosis cost real time, twice.

### 6.2 More than one dev server, more than one database

Old sessions leave servers running out of other worktrees, each pointed at its **own** `data/mythx.db`. KJ opens the port he always uses, not the one you just announced. Before diagnosing "still broken":

```sh
lsof -nP -iTCP -sTCP:LISTEN | grep node          # which ports
ps -o command= -p <pid>                           # which worktree
lsof -p <pid> | grep mythx.db                     # which database
```

If the failure isn't in your server's log, he hit a different server. Put fixes on the port he already uses.

### 6.3 Individually green PRs can break `main` together

`main` squash-merges, and each PR's CI runs against its own base. This sprint, #693 (a new test mocking `@/lib/flags`) and #724 (a new export from that module) were each green and broke three tests once both had landed. Later, #730 and #733 merged cleanly as text but failed four tests together. **After merging a batch, run the full gate on combined `main`.** CI's per-PR runs will not catch this for you.

### 6.4 Session writes are revision-checked

After #719, `save()` refuses a snapshot another writer superseded (`StaleSessionError`) and refuses to recreate a deleted session (`SessionDeletedError`). Create with `create()`, never `save()`. Wrap any read-modify-write that spans a model call or other slow work in `mutate()`, which re-reads and retries; the frame executor and scene art both do this. See `docs/dev/session-revisions.md`, and #736 for the caveat.

### 6.5 The stream only carries prose

Since #726, a step's narration is released only when that step made no tool calls, because a step's text arrives _before_ the tool calls that classify it. Don't "restore live streaming" by streaming text as it arrives: that is exactly how the GM's reasoning about hidden clocks and NPC dispositions reached players.

### 6.6 Environment

- Node 22: `export PATH=/Users/kj/.nvm/versions/node/v22.19.0/bin:$PATH`
- Gate: `pnpm turbo build typecheck test lint --concurrency=2 --force`, plus changed-file Prettier and `pnpm audit --prod`
- Two lint warnings in `packages/tools/src/adapters/langgraph-adapter.ts` predate this sprint.
- `__goldens__/` is in `.prettierignore` on purpose. Goldens are compared byte for byte; update them with `vitest -u` only after reading the diff.

---

## 7. How to pick this up

1. `git switch main && git pull` in a fresh worktree. Run the gate and confirm 55/55.
2. Read §3 Lane A and take #733's review. #735 is done (#743).
3. Decide whether to file the latency issue.
4. Before the release cut, play a new game on a **bundled** world _and_ a **generated** world. The generated world is the one that exercises the no-art path (#731).
