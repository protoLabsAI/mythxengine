---
"@mythxengine/mcp-server": patch
---

`set_time` refuses a fractional `day`/`hour`/`minute`, `advance_time` a fractional `minutes`, and `create_character` a fractional `maxStress`: the game snapshot no longer accepts fractional time or stress counts.
