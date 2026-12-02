---
"@mythxengine/tools": patch
"@mythxengine/mcp-server": patch
---

`save_generation_result` clamps generated ability scores to the world's own ability ranges (`minValue`/`maxValue` from the seed's rules, or the base -5..5 set) instead of a fixed -3..3, which silently cut a 0..100 world's scores down to 3. Unknown ability ids and non-number values are left for the world-fit check to reject.
