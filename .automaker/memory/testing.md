---
tags: [testing]
summary: testing implementation decisions and patterns
relevantTo: [testing]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 10
  referenced: 1
  successfulFeatures: 1
---

# testing

#### [Gotcha] Verification blocker: File system access failed in current session despite working in previous session, preventing build and test execution (2026-02-24)

- **Situation:** Previous implementation session completed code changes; current session attempted verification but all file reads failed with exit code 1
- **Root cause:** Unknown root cause - suggests worktree permissions, sandbox restrictions, or environment state mismatch between sessions
- **How to avoid:** Changes believed correct based on code inspection but lack runtime verification; risks undetected compilation or type errors

#### [Pattern] Create comprehensive automated verification suite for framework integration patterns (file existence, imports, provider nesting, schema format) since these integration points are error-prone (2026-02-24)

- **Problem solved:** Feature requires 6 separate files, specific import patterns, provider nesting, and schema structure. Manual verification is error-prone.
- **Why this works:** CopilotKit integration has many subtle failure modes: missing import, wrong component, schema mismatch, provider positioning. Each is individually possible to overlook. Test suite (8 tests) catches structural integration errors that code review might miss.
- **Trade-offs:** Initial investment in verification tests (8 test cases) catches integration mistakes early rather than discovering them at runtime through silent failures
