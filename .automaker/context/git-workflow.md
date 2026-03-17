# Git Workflow

## Branch Strategy

This project uses **main** as the only long-lived branch. There is NO `dev` or `staging` branch.

- **Feature branches**: `feature/*` → PR targets `main`
- **Epic branches**: `epic/*` → PR targets `main`
- **Merge strategy**: Squash merge

## For Agents

- Always branch from `main`
- Always PR to `main`
- `prBaseBranch` = `main`
- Do NOT reference `origin/dev` — it does not exist
