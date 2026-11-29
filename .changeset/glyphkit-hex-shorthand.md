---
"@mythxengine/glyphkit": patch
---

`hexToRgb` accepts three-digit shorthand hex (`#rgb`, `#` optional), expanding each digit the way CSS does (`#abc` → `#aabbcc`). The color utilities built on it (`lighten`, `darken`, `saturate`, `mix`, `getLuminance`, `getContrastRatio`, `isLight`, `hexToHsl`) no longer throw on shorthand values the theme generator already accepts. Any other input still throws `Invalid hex color`.
