# Publishing `@mythxengine/glyphkit` — Next Steps

As of 2026-05-19, after PR #540 lands, the package is fully prepared for first publish. Two human-only blockers remain (auth + scope), one automated bump (version-packages, queued as a follow-up PR), and one final user-run command (`pnpm release`).

## Status

| #   | Blocker                         | Owner       | Status                                   |
| --- | ------------------------------- | ----------- | ---------------------------------------- |
| 1   | npm authentication              | You         | ⬜ — needs `npm login` (interactive)     |
| 2   | `@glyphkit` scope ownership     | You         | ⬜ — confirm after login                 |
| 3   | Provenance vs. local publish    | Auto        | ✓ `publishConfig.provenance` removed     |
| 4   | Repository URL casing           | Auto        | ✓ `protolabsai` → `protoLabsAI`          |
| 5   | Commit + version-bump + release | Mostly auto | 🟡 PR #540 + follow-up release PR queued |

## 1. npm authentication

```bash
npm whoami   # currently 401 Unauthorized
npm login
```

Interactive step — has to be run by a human at the terminal.

## 2. `@glyphkit` scope ownership

After login, confirm we own (or can claim) the scope on the public registry:

```bash
npm access list packages @glyphkit
# If the scope is taken by someone else, the publish will fail
# and we'd need to pick a different name (e.g. @protolabs/glyphkit, glyphkit-core unscoped)
```

Scoped packages on the public npm registry require the scope to either be unused (you can claim it on first publish) or owned by an org you're a member of.

## 3. ~~Provenance~~ ✓ resolved

Dropped `publishConfig.provenance: true` from `packages/mythx-theme/package.json`. Re-enable when a GitHub Actions release workflow lands (gated on the org's GH Actions quota being restored).

## 4. ~~Repository URL casing~~ ✓ resolved

`repository.url`, `homepage`, and `bugs.url` now all use `protoLabsAI`.

## 5. Release sequence

PR #540 includes the rename + library build-out. After it merges, a follow-up PR will land with `pnpm version-packages` applied (bumps 0.1.0 → 0.2.0, writes the CHANGELOG, consumes the queued changeset).

The final publish is:

```bash
# After both PRs are on main and you've completed steps 1 + 2:
pnpm release
```

`pnpm release` runs `pnpm --filter @mythxengine/glyphkit build && changeset publish`. It will prompt for npm OTP if 2FA is enabled on the account.

## Smoke test after publish

```bash
mkdir /tmp/glyphkit-smoke && cd /tmp/glyphkit-smoke
npm init -y
npm install react react-dom @mythxengine/glyphkit
node -e "console.log(Object.keys(require('@mythxengine/glyphkit')).length, 'exports')"
```

Should print a positive count of exports without throwing.

## Follow-ups (not blocking)

- Add a `CHANGELOG.md` to `packages/mythx-theme/` (Changesets generates it automatically on the first version bump).
- Set up a release GitHub Action once Actions minutes are back, using `changesets/action` to open a release PR on every changeset push. Re-enable provenance at that point.
- Track published bundle size (currently ~145 kB packed / 851 kB unpacked).
