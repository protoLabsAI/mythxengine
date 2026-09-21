# @mythxengine/mcp-server

## 0.4.0

### Minor Changes

- World packs can now run a d100 roll-under ruleset end to end, configured through `rules` rather than through code (#778).

  A world's `rules` block reaches every path the engine resolves: `roll_test`, `attack` and `rollInitiative` all roll the world's own die under the target, so a better character succeeds more often rather than less. Around that, `mechanics` gained the axes a percentile horror game needs — criticals on doubles and always-fail bands, stress as a penalty that climbs on failure, custom tests that fire on a critical failure (a panic check), Health then Wounds then a death save, armor that breaks when a hit meets it, and switches to turn off the Forged-in-the-Dark layer per world.

  Ships **Cold Salvage**, the first bundled world to carry its own `rules` block: a salvage crew on a tonnage contract, mated to a mining tender that went quiet six years ago and whose lights came back on eleven days ago.

  Also in this release: the session action endpoint requires authentication and only lets you act as yourself; every tool dispatch drops the session's cached snapshot when a handler throws, so a half-applied change can't be written by the next tool; world packs are validated against their own ability set; and the rules cache refreshes across processes without a restart.
