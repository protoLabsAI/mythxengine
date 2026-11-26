---
"@mythxengine/mcp-server": patch
---

`tick_clock` now reports `flagsRemoved` (the stage's `consequences.removeFlags`) alongside `flagsSet`, on both the doom result and a normal stage advance, matching the auto-tick path.
