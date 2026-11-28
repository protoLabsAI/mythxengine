---
"@mythxengine/tools": patch
"@mythxengine/mcp-server": patch
---

`recover_stress` refuses a fractional or negative `bonuses`: a fractional bonus stored a fractional `stress.current`, which the character snapshot rejects in STATE_SYNC.
