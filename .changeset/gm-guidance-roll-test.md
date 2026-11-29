---
"@mythxengine/tools": patch
"@mythxengine/mcp-server": patch
---

`get_gm_guidance` in `resolution` mode teaches the frame GM prompt's roll test: roll only when the outcome is uncertain, something opposes the PC, and failure has a real cost. It adds the no-roll-for list and the one-roll-per-action rule, and drops the old "uncertain outcome, meaningful stakes, opposition exists" rule.
