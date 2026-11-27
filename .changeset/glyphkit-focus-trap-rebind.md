---
"@mythxengine/glyphkit": patch
---

`useFocusTrap` now re-binds when its container element is replaced while the trap stays active (for example a keyed remount). It used to keep listening on the detached node. A re-bind keeps the activation's trap-stack entry and restore target, so deactivating still returns focus to the element focused before the trap first activated.
