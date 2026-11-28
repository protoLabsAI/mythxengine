---
"@mythxengine/glyphkit": patch
---

Popover no longer re-subscribes its document listeners when re-rendered with a new inline `onOpenChange` (it reads the latest callback from a ref), and it shares the focus-trap module's focusable selector instead of keeping its own copy.
