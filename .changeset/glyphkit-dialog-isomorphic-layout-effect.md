---
"@mythxengine/glyphkit": patch
---

`Dialog`, `DialogTitle` and `Drawer` use an isomorphic layout effect (`useLayoutEffect` in the browser, `useEffect` on the server), so server-rendering them no longer logs React 18's `useLayoutEffect` warning. Browser behaviour is unchanged.
