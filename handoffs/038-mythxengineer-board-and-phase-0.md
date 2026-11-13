# Handoff 038 — mythxEngineer on its own board, and #863 Phase 0

**Date:** 2026-11-13
**Status:** Phase 0 of #863 is done; `main` is at `4be00524`, the board has no open cards, and the next task is in the agent's inbox
**Does not supersede:** [036](./036-feb-vision-restoration.md), the product plan of record. #863 is the forward plan, and [037](./037-reliability-pass-and-sprint-handoff.md) §6 is still the trap list.

---

## TL;DR

- **mythxEngineer** is a protoAgent agent that now does the coding work for this repo. It has a persona, a GlyphKit design subagent, coding delegates, and its own project board with at most two coders working at once.
- **About 30 PRs merged on 11-11 and 11-12.** They cover:
  - the September backlog triaged and cleared;
  - the security-audit refresh;
  - Phase 0 of #863: turn telemetry, a turn driver, a latency report, the purpose-built `frame/gm.md` prompt, deletion of the chat-era prompts, and Langfuse recording of generations and I/O.
- **Phase 0 result:** the prompt rewrite did **not** make turns faster. Over 40 turns, p50 time to first narration went from 22.6 s to 24.6 s, against a 4 s target, and steps per turn went from 4.2 to 4.8. Narration still arrives with the frame, not ahead of it. See #873 for the full table.
- **Cost is now visible.** A turn sends about 115k–129k input tokens for about 1k output tokens, roughly $0.60–0.68 per turn on Opus. **Every call reported zero cached tokens.**
- **In flight:** a token-budget audit plus prompt caching, sent to the agent as inbox item #50. The agent has not reported back yet.

---

## 1. What landed

### Triage, security refresh and leftovers (11-11 to 11-12)

#875 (security-audit fix; the zod advisory is ignored pending **#876**), #864, #865, #866, #867, #868, #870, #871, #874, #862, #885 (chat-retirement leftovers). #869 was closed unmerged. Issues #709 and #712 were closed as made stale by #863.

### Board cards, done by the agent's coders

| PR   | What |
| ---- | ---- |
| #886 | Client provenance schema keeps `pixelScale` (#881) |
| #887 | `flashback` and `push_roll` keep the world's stress minimum (#884) |
| #888 | `validateRulesConfig` rejects `replace` combined with `add`/`override` (#883) |
| #889 | Image gen: honest error codes and timing (#880) |
| #890 | Rules: range refine, JSDoc, rulebook links (#879) |
| #891 / #892 | #873 telemetry: child spans for model steps, tools and the recovery pass, plus projection/commit spans and player-facing timings |
| #893 | Flashback chip prices against the player character (#878) |
| #894 | pixelgen `upscaleFactor 1` keeps pixel cleanup (#882) |

### #863 Phase 0

| PR   | What |
| ---- | ---- |
| #895 | `pnpm frame:latency`: a latency report built from the #873 turn spans in Langfuse |
| #896 | `pnpm frame:drive`: plays N scripted turns through the real frame endpoint |
| #899 | The report reads Langfuse's flattened `attributes.<key>` metadata (#898) |
| #900 | `frame/gm.md`: the purpose-built frame GM prompt (`PromptName.FrameGm`) |
| #901 | An invalid `imagegen-config.json` no longer kills the server (#897) |
| #903 | Deleted the chat-era prompt scaffolding, `narrationMode` and the persona picker |
| #902 / #904 | Langfuse: generations recorded; turn, step and tool I/O set and capped at 8000 characters (`MYTHX_TRACE_CONTENT` turns content off); `ROOT_CONTEXT` used for the detached spans |

---

## 2. Phase 0 numbers (baseline → after the rewrite)

Both runs used `claude-opus-4-6`, 20 turns on `world:bundled-port-miriam` and 20 on a generated world.

| | First narration p50 | First narration p90 | Frame p50 | Steps (mean) |
| --- | --: | --: | --: | --: |
| all 40 turns | 22.6 s → 24.6 s | 36.8 s → 39.5 s | 22.6 s → 25.5 s | 4.2 → 4.8 |

The baseline is in the [#873 issue comment](https://github.com/protoLabsAI/mythxengine/issues/873#issuecomment-6838033441); the re-measure is the latest comment on #873. What the numbers say:

- **Turns are slower because they take more steps, not because each step is slower.** At about 5 s per step, 0.6 extra steps covers most of the increase.
- **The levers are fewer tool round-trips before narration, prompt caching, and Phase 1's beat pipeline**, which streams narration first.

---

## 3. In flight: token audit and prompt caching

KJ asked for this on 11-13. The agent's brief, which is inbox #50 and also saved as a scratch file, has three steps:

1. **Audit:** a research issue titled "GM turn token budget audit". It breaks a turn's input tokens down into:
   - the static and per-session parts of the system prompt;
   - the world summary and the session snapshot;
   - the replayed history;
   - the tool schemas;
   - tool results as they pile up across steps;
   - how the input grows from step to step.

   It then ranks the levers by tokens saved, effort and risk.
2. **Caching:** find out why cached tokens are zero. It could be that `providerOptions.anthropic.cacheControl` is never set, that the OAuth path drops it, or that a prefix that changes every turn breaks it. Then fix it. The proof is `cache_read > 0` on steps 2+ and on the next turn.
3. **Cards** for the top levers, with these rules:
   - plumbing changes go straight onto the board;
   - **anything that changes what the GM sees goes to KJ as a proposal first**;
   - a re-measure is at most 20 turns on one world unless KJ approves more spend.

**Next owner:** check whether the audit issue exists. Verify its numbers against Langfuse before acting on them. Then review its card plan.

---

## 4. mythxEngineer: how it's set up

- **Workspace:** `~/Library/Application Support/studio.protolabs.protoagent/workspaces/mythxEngineer-c760`, on port **7884**. Start and stop it with `protoagent fleet up|down|ls`.
- **Persona:** `config/SOUL.md`; there are backups beside it.
  - It may do these without asking: code in worktrees, commit, push, open PRs, and merge its own PR on a QA-panel **PASS at the exact head**.
  - These are KJ's calls: merging on WARN, product and design calls, and anything hard to undo.
  - It asks questions only in the chat KJ is in, never with `request_decision` from background threads.
- **Config:** `config/langgraph-config.yaml`.
  - Commands run without approval (`run_requires_approval: false`).
  - Compaction runs on Haiku. Do not use Codex here: its quota is blocked until about 11-17.
  - `engineer` is disabled; plugin installs re-enable it, so check after every install.
  - Delegates: sonnet, opus (claude-agent-acp) and codex (codex-acp).
  - Project board: projectBoard-plugin v0.80.1, at most 2 coders. `setup_cmd` turns off the pre-push hook per worktree, copies `apps/web/.env`, and runs `pnpm install --frozen-lockfile --prefer-offline`. `local_gate_cmd` is `pnpm turbo typecheck test lint --filter="...[origin/main]"`.
- **Design subagent:** `glyphkit-steward`, in `plugins/mythx-design/`. It is read-only on code, and it can create and update HTML artifacts against GlyphKit tokens.
- **Theme:** `config/theme.json`: a dark kingdom-quest palette with gold accent, amethyst borders, square corners and hard shadows.

### Talking to it

- **Inbox:** `POST http://127.0.0.1:7884/api/inbox`.
  - Use Bearer auth with the token in `workspaces/.fleet-token`.
  - The body is `{text, priority: now|next|later, source, dedup_key}`.
  - Build the body with `jq --rawfile` from a file; a shell-quoted message breaks on apostrophes.
  - `now` blocks until the message is delivered.
- **Board:** `.../api/plugins/project_board/{cards,features,features/{id}/(review|attach-pr|block|done|ready|ready-check|dep|merge-hold)}`, also with Bearer auth.
  - Strip control characters (`tr -d '\000-\010\013\014\016-\037'`) before `jq`.
- **Audit log:** `workspaces/mythxEngineer-c760/audit/audit.jsonl`. The `ts` of its last line is the cheapest way to see whether the agent is stalled.

---

## 5. Traps found this session

1. **Board worktrees and the pre-push hook.** Under load, the hook flakes web tests and blocks pushes from board worktrees. The fix is `git config extensions.worktreeConfig true` on the repo, plus `git config --worktree core.hooksPath /dev/null` in each board worktree (`setup_cmd` does this). CI is still the gate.
2. **`/review` (fix-round bounce) is refused while the merge gate is working the card.** Retry it in a loop; `merge-hold` does not help. Act only on QA-panel verdicts for the **current head**, or the agent will double a fix round.
3. **The ready gate:** a medium card can touch at most 4 files, and cards that share a file need a `depends_on` edge. Split cards instead of arguing with the gate (the Langfuse card was split this way).
4. **The decisions API strands the agent.**
   - The answer route blocks for 120 s and then shows a false "Couldn't send".
   - Records close only when the turn ends, and "Try again" is not idempotent.
   - A record left over from before a restart can only be cleared with the cancel route.

   These are protoAgent #5099, #5106 and #5107. The persona now keeps the agent off `request_decision` in background threads.
5. **`run_command` blocks on backgrounded children** such as `pnpm dev &`. The 900 s stall watchdog then kills the turn, though the children keep running. This is protoAgent #5207. Start long jobs detached with `nohup … </dev/null &`, or run them from a chat session.
6. **The required QA panel check stays pending while any other check is red**, including Security Audit. A PR stuck on "QA panel pending" usually has a red check somewhere else. A stuck Cloudflare Pages check cleared with an empty commit.
7. **Combined main:** after a batch merges, run `pnpm turbo build typecheck test lint --concurrency=2 --force`.

---

## 6. Open items for KJ

- **Token audit proposals:** these will arrive on the audit issue. Changes that alter what the GM sees need KJ's approval.
- **#863 Phase 1 planning:** the beat pipeline, with "fewer steps before narration" as an explicit goal. It has not been started; the plan is for the agent to put cards in the backlog for KJ's approval.
- **#876 (zod 4):** unblocks removing the audit ignore. It can run on the second coder slot.
- **Cleanup batch, not yet carded:**
  - delete the remaining raw prompt files;
  - remove the dead session-route references (`providers.tsx`, `JoinCodeInput`, `SessionCard`);
  - escape regex characters in `compileTemplate`;
  - add a `toPromptDataBlock` test.
- **KJ's own data:** the stale `quality` key in `data/imagegen-config.json` (#897 made the server tolerate it). The stale beads directory at the repo root (beads was removed on 2026-06-10) was confirmed stale and deleted; issues are tracked on GitHub.
- **Parked:** design step 6, and lockpicking (Prototype D), which is out of scope for this pass.
