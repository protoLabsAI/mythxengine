# Publishing `@glyphkit/core` — Next Steps

Current state (as of the rename + Storybook strip): the package is technically packable (`npm pack --dry-run` produces a clean 113.6 kB tarball with 17 files), but five blockers prevent an actual `pnpm release` from succeeding.

## Blockers

### 1. npm authentication

```bash
npm whoami   # currently 401 Unauthorized
npm login
```

Interactive step — has to be run by a human at the terminal.

### 2. `@glyphkit` scope ownership

After login, confirm we own (or can claim) the scope on the public registry:

```bash
npm access list packages @glyphkit
# If the scope is taken by someone else, the publish will fail
# and we'd need to pick a different name (e.g. @protolabs/glyphkit, glyphkit-core unscoped)
```

Scoped packages on the public npm registry require the scope to either be unused (you can claim it on first publish) or owned by an org you're a member of.

### 3. Provenance vs. local publish

`packages/mythx-theme/package.json` currently has:

```json
"publishConfig": { "access": "public", "provenance": true }
```

`provenance: true` requires Sigstore OIDC, which is only available when publishing from a CI environment with `id-token: write` permission (GitHub Actions, GitLab CI). It will **fail from a local terminal** with no useful error.

Two options:

- **Drop provenance for local publish** — remove the `"provenance": true` field. Lose the npm-verified attestation badge.
- **Move publishing to GitHub Actions** — add `.github/workflows/release.yml` with `permissions: { id-token: write, contents: write }` running `pnpm release`. Note: per our project memory, the org's GH Actions minutes quota is currently depleted, so this path is gated on that being restored or topped up.

Recommendation: drop provenance for the 0.x prereleases; re-enable when we set up the GH Actions release workflow.

### 4. Repository URL casing

`packages/mythx-theme/package.json` references `github.com/protolabsai/mythxengine` but the actual org name is `protoLabsAI`. GitHub redirects, but npm shows the literal URL on the package page. Fix all three:

- `repository.url`
- `homepage`
- `bugs.url`

### 5. Commit + release sequence

There's an unconsumed changeset (`.changeset/glyphkit-initial-release.md`) queued for a `minor` bump, and ~258 uncommitted changes from the rename + Storybook strip.

```bash
# Commit the rename / strip work
git add -A
git commit -m "feat(glyphkit): rebrand to @glyphkit/core, strip RPG-specific Storybook"

# Consume the changeset: bumps 0.1.0 → 0.2.0, writes CHANGELOG, deletes the changeset file
pnpm version-packages

# Commit the version bump + changelog
git add -A
git commit -m "chore(release): @glyphkit/core@0.2.0"

# Build + publish (runs `pnpm --filter @glyphkit/core build && changeset publish`)
pnpm release
```

`pnpm release` will prompt for npm OTP if 2FA is enabled on the account.

## Smoke test after publish

```bash
# In a scratch directory:
mkdir /tmp/glyphkit-smoke && cd /tmp/glyphkit-smoke
npm init -y
npm install react react-dom @glyphkit/core
node -e "console.log(Object.keys(require('@glyphkit/core')))"
```

Should print the public exports without throwing.

## Optional follow-ups

- Add a `CHANGELOG.md` to `packages/mythx-theme/` once the first release lands (Changesets generates it automatically).
- Add a release GitHub Action once Actions minutes are back, using `changesets/action` to open a release PR on every changeset push.
- Consider adding `bundle-analyzer` to track the published size over time (currently ~700 kB unpacked).
