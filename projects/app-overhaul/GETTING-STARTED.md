# Getting Started with App Overhaul

**Welcome!** This guide helps you understand the app overhaul project structure and start contributing immediately.

---

## Quick Orientation

### What is This Project?

**MythxEngine App Overhaul** is the transformation of the RPG MCP platform into a commercial 16-bit retro storytelling desktop application. Think: Jackbox meets tabletop RPGs with AI game masters.

### Where Are We Now?

**Current Status**: Pre-M0 (Foundation not started)

**Next Steps**: M0 Phase 1 (Engine Overhaul) - BLOCKING all other work

---

## File Structure

```
projects/app-overhaul/
├── README.md                  ← START HERE (master roadmap)
├── WORKSTREAMS.md             ← Team coordination guide
├── GETTING-STARTED.md         ← This file
│
├── m0-foundation/             ← MILESTONE 0 (2-3 weeks)
│   ├── README.md              │  • Engine overhaul (FitD mechanics)
│   ├── phase-1-engine-overhaul.md
│   ├── phase-2-type-system.md
│   └── phase-3-icon-system.md
│
├── m1-core-experience/        ← MILESTONE 1 (4-6 weeks)
│   ├── README.md              │  • Solo mode with AI party
│   ├── phase-1-agent-stage-control.md
│   ├── phase-2-multiplayer-interrupts.md
│   ├── phase-3-image-integration.md
│   ├── phase-4-engine-flows.md
│   ├── phase-5-scene-framing.md
│   └── phase-6-inventory-ui.md
│
├── m2-multiplayer/            ← MILESTONE 2 (3-4 weeks)
│   ├── README.md              │  • Jackbox-style couch RPG
│   ├── phase-1-phone-view.md
│   ├── phase-2-dual-screen-sync.md
│   ├── phase-3-qr-code-sharing.md
│   └── phase-4-chat-system.md
│
│   ├── README.md              │  • Electron desktop app
│   ├── phase-1-sqlite-migration.md
│   ├── phase-2-in-process-agents.md
│   ├── phase-3-electron-shell.md
│   ├── phase-4-build-pipeline.md
│   └── phase-5-licensing.md
│
└── m4-polish/                 ← MILESTONE 4 (2-3 weeks)
    ├── README.md              │  • Launch preparation
    ├── phase-1-demo-experience.md
    ├── phase-2-marketing-pages.md
    ├── phase-3-content-creation.md
    └── phase-4-launch-prep.md
```

---

## How to Use This Structure

### 1. **Understand the Big Picture**

Read in this order:

1. `README.md` - Master roadmap, dependency graph
2. `WORKSTREAMS.md` - Parallel vs sequential work
3. Current milestone README (e.g., `m0-foundation/README.md`)
4. Specific phase file you're working on

---

### 2. **Find Your Starting Point**

**If you're backend-focused**:
→ Start with `m0-foundation/phase-1-engine-overhaul.md`

**If you're frontend-focused**:
→ Start with `m0-foundation/phase-3-icon-system.md` (can run parallel)

**If you're full-stack**:
→ Start with `m0-foundation/README.md`, pick based on interest

**If you're DevOps**:
→ Help with testing in M0-M1 (M3 desktop planning was retired — desktop ships via Tauri, see PR #214)

**If you're designer/content**:
→ Skip to `m4-polish/` planning, help with UX in M0-M1

---

### 3. **Check Dependencies**

Before starting ANY phase:

```bash
# Check if dependencies are met
✅ M0 Phase 1 requires: Nothing (can start now)
✅ M0 Phase 2 requires: Phase 1 complete
✅ M0 Phase 3 requires: Nothing (can run parallel to Phase 1-2)

✅ M1 Phase 1 requires: M0 100% complete
✅ M1 Phase 2 requires: M1 Phase 1 complete
✅ M1 Phase 3 requires: M0 complete (can parallelize)
# ... etc
```

**Dependency Graph**: See `README.md` for visual diagram

---

### 4. **Track Your Progress**

Each phase has a **checklist** at the bottom. As you work:

1. Open the phase markdown file
2. Check off tasks as you complete them
3. Update the milestone README with your progress
4. Notify team when phase is complete

**Example**:

```markdown
# m0-foundation/phase-1-engine-overhaul.md

## Sub-Phase 0: Critical Fixes

- [x] Add armorValue field
- [x] Update getArmorValue()
- [ ] Fix ESLint errors ← YOU ARE HERE
```

---

## Working on a Phase

### Standard Workflow

```bash
# 1. Create feature branch
git checkout -b your-name/m0-phase-1-engine

# 2. Read the phase file thoroughly
cat projects/app-overhaul/m0-foundation/phase-1-engine-overhaul.md

# 3. Work through tasks in order
# ... code, test, commit ...

# 4. Verify completion criteria
pnpm test
pnpm tsgo --noEmit
pnpm build

# 5. Update phase checklist
# Edit the .md file, check off completed tasks

# 6. Create PR
git push origin your-name/m0-phase-1-engine
gh pr create --title "M0 Phase 1: Engine Overhaul" --body "Implements FitD mechanics per phase-1-engine-overhaul.md"

# 7. Notify team when merged
# Post in team chat: "M0 Phase 1 complete, M0 Phase 2 can start"
```

---

## Phase File Anatomy

Every phase file follows this structure:

```markdown
# MX Phase Y: Title

**Duration**: X weeks
**Owner**: Role
**Dependencies**: What must be done first
**Parallel Work**: What can run simultaneously

## Overview

High-level description

## Tasks

Detailed checklist

## Deliverables

What you'll produce

## Verification

How to confirm it works

## Handoff Checklist

What to do before marking complete
```

---

## Common Questions

### Q: Can I work on M1 before M0 is done?

**A**: NO. M0 is **BLOCKING**. The engine mechanics don't exist yet, so building UI for them will fail.

**Exception**: M0 Phase 3 (Icon System) can run parallel to Phase 1-2.

---

### Q: Can I skip a phase I don't like?

**A**: Check the dependencies first:

- **If nothing depends on it** → Can defer to later (e.g., M1 Phase 5 Scene Framing)
- **If other phases need it** → Can't skip, will block downstream work

**Rule of Thumb**: Phases in the **critical path** can't be skipped.

---

### Q: What if I finish early?

**A**: Great! Options:

1. **Help with parallel work** - Check `WORKSTREAMS.md` for what's running
2. **Get ahead** - Start next sequential phase (if dependencies met)
3. **Improve quality** - Add tests, docs, polish to current phase
4. **Playtest** - Try the feature as a user, find UX issues

---

### Q: What if I'm running late?

**A**: Communicate early:

1. **Update phase status** - Mark as "delayed" in milestone README
2. **Notify team** - Especially if you're blocking others
3. **Ask for help** - Can someone pair with you?
4. **Re-scope** - Can we cut features to ship on time?

**Don't** suffer in silence - late phases cascade to entire project.

---

### Q: How do I know what to test?

**A**: Each phase has a **Verification** section with:

- Commands to run (`pnpm test`, `pnpm build`, etc.)
- Manual test steps
- Expected outcomes

Follow those exactly before marking phase complete.

---

### Q: Where do I ask questions?

**A**: Depends on the question:

- **Clarify requirements** → Comment on the phase file, tag PM
- **Technical blockers** → Team chat, tag relevant lead
- **Design decisions** → Schedule sync meeting, don't block
- **Bugs** → File GitHub issue, link to phase

---

## Team Roles & Responsibilities

### Project Manager

- **Maintains** this project structure
- **Updates** milestone status weekly
- **Resolves** blockers and dependencies
- **Coordinates** handoffs between phases

### Backend Lead

- **Owns** M0 Phases 1-2, M1 Phases 1-2, 4
- **Reviews** PRs for engine/tools packages
- **Ensures** API stability

### Frontend Lead

- **Owns** M0 Phase 3, M1 Phases 3, 5, 6
- **Reviews** PRs for web app components
- **Ensures** design system consistency

### DevOps Lead

- **Owns** M3 (Desktop Distribution)
- **Supports** build pipeline, testing infra
- **Monitors** performance, crashes

### Designer/Content

- **Owns** M4 Phases 1-3 (Demo, Marketing, Content)
- **Supports** UX feedback throughout
- **Creates** assets for all milestones

---

## Daily Workflow

### Morning Standup (15 min)

**Format**: See `WORKSTREAMS.md` → Communication Patterns

**Quick Version**:

```
What I did yesterday
What I'm doing today
Any blockers
```

---

### During Work

**Keep phase files updated**:

- Check off tasks as you complete them
- Add notes if you deviate from plan
- Document decisions in phase file

**Commit frequently**:

```bash
git commit -m "M0 Phase 1: Implement outcome.ts"
git commit -m "M0 Phase 1: Add GM move matrix"
git commit -m "M0 Phase 1: Wire stress mechanics"
```

---

### End of Day

**Update status**:

- Phase README if you completed a sub-phase
- Milestone README if you're changing progress %
- Team chat with summary

---

## Milestone Completion

When a **full milestone** (M0, M1, etc.) is done:

### 1. Verify Success Criteria

Check the milestone README's "Success Criteria" section:

```markdown
## Success Criteria

M0 is **complete** when:

- [ ] All tests pass
- [ ] Engine mechanics verified
- [ ] Types complete
- [ ] Icons working
```

**ALL** checkboxes must be ✅ before proceeding.

---

### 2. Demo the Milestone

Schedule a team demo:

- Show completed features
- Playtest for 15-30 minutes
- Gather feedback
- Document issues for next milestone

---

### 3. Retrospective

What went well?
What didn't?
What should we change for next milestone?

---

### 4. Plan Next Milestone

Read next milestone README:

- Understand phases
- Assign owners
- Set target dates
- Identify risks

---

## Troubleshooting

### "I can't find the file mentioned in a phase"

**Possible Causes**:

1. File hasn't been created yet (you're creating it!)
2. File path changed since planning
3. Typo in phase file

**Fix**: Search for similar filenames, update phase file if needed.

---

### "Tests are failing but I followed the instructions"

**Debug Steps**:

1. Check if you're on the right branch
2. Pull latest from main
3. Run `pnpm install` (dependencies changed?)
4. Clear build cache: `pnpm clean && pnpm build`
5. Ask in team chat with error output

---

### "Phase is taking 2x longer than estimate"

**Options**:

1. **Re-scope**: What can we cut?
2. **Pair program**: Get help from another dev
3. **Extend timeline**: Accept the delay, update plan
4. **Defer**: Move phase to later milestone

**Decision**: Coordinate with PM, don't make unilaterally.

---

## Resources

### Internal Docs

- **Original PRD**: `docs/dev/app-overhaul-prd.md`
- **Engine Plan**: `projects/engine-overhaul/`
- **Desktop Plan**: retired (desktop ships via Tauri, see PR #214)
- **Web Architecture**: `projects/web-app-architecture/`

### External References

- **Blades in the Dark SRD**: https://bladesinthedark.com/greetings-scoundrel
- **TypeScript Handbook**: https://www.typescriptlang.org/docs/
- **Electron Docs**: https://www.electronjs.org/docs/latest/
- **Next.js Docs**: https://nextjs.org/docs

### Tools

- **Type Checking**: `pnpm tsgo --noEmit`
- **Testing**: `pnpm test`
- **Build**: `pnpm build`
- **Lint**: `pnpm lint`

---

## Quick Start Checklist

New to the project? Do this:

- [ ] Read `README.md` (master roadmap)
- [ ] Read `WORKSTREAMS.md` (coordination)
- [ ] Read this file (`GETTING-STARTED.md`)
- [ ] Identify your role (backend/frontend/etc.)
- [ ] Check current milestone status
- [ ] Read your assigned phase file
- [ ] Verify dependencies are met
- [ ] Create feature branch
- [ ] Start working!

---

## Need Help?

**Slack/Discord**: #app-overhaul channel
**GitHub**: Open issue with `question` label
**Email**: [project-lead-email]

**Don't hesitate to ask!** Better to clarify now than fix mistakes later.

---

**Good luck!** 🚀

---

**Last Updated**: 2026-02-04
**Maintained By**: Project Manager
