---
"@mythxengine/mcp-server": patch
---

`start_combat` refuses an inline enemy whose `hp` exceeds its `maxHp`, and `start_combat`, `create_character` and `apply_damage` refuse fractional HP and damage values. These states used to be stored, and then the frame projection could not parse them.
