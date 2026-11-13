# Agent Instructions

This project tracks issues on GitHub. Use the `gh` CLI (or the web UI) to
find, claim, and close work.

## Landing the Plane (Session Completion)

When ending a work session, finish these steps; work isn't complete until it is pushed, because unpushed work is stranded on this machine.

1. **File issues for remaining work** - Create issues for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Push to the remote:**
   ```bash
   git pull --rebase
   git push
   git status  # should show "up to date with origin"
   ```
5. **Clean up** - Clear stashes, prune remote branches
6. **Verify** - All changes committed AND pushed
7. **Hand off** - Provide context for next session

Push it yourself rather than handing the push back to the user; if the push fails, resolve the cause and retry.

