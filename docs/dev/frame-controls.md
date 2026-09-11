# Frame client controls

The frame client admits one turn or push request at a time. It sends the displayed
turn or frame identifier required by [server admission](./frame-admission.md).
Leaving a session aborts its browser requests and ignores late results; this does
not roll back or cancel work the server may already have accepted.

Suggested actions prefill and focus the parser when free text is available. With
free text disabled, selecting an enabled suggestion submits it directly. Parser
text remains until the request succeeds so a failed request does not erase the
player's plan. Selecting a shop item adds its name and identifier to the next
submitted intent, just as selecting a combat target does.

The push decision uses GlyphKit's Dialog focus trap. While it is open, the frame
behind it is inert, including history shortcuts and parser submission. The two
outcome buttons remain the explicit decision; Escape and overlay clicks do not
silently accept an outcome. Busy and historical scene bands disable their controls.

Escape is also the app-wide shortcut for opening Settings on every page except
home. It yields to any open modal. A keypress that starts while an
`aria-modal="true"` element is mounted belongs to that dialog, whether the dialog
closes on Escape (the world library's creation dialog, the entity image editor) or
ignores it (the push decision). The check runs in the window capture phase, before
any dialog can react, so it does not depend on listener order. GlyphKit's `Dialog`,
`AlertDialog`, `Drawer`, and overlaid `PixelDialog` all set the attribute. A
hand-rolled modal must set it too, or Escape will open Settings over the modal
and the Settings overlay will take the next click (#694).

Initial history merges with locally completed turns instead of replacing them.
Late initial loads and turn/push replies cannot populate another session.

## Synthetic browser regression

Build workspace packages, then run an isolated Next development server:

```bash
NEXT_PUBLIC_FEATURE_FRAME_LOOP=true pnpm --filter @mythxengine/web dev:next --hostname 127.0.0.1 --port 3013
```

In another terminal:

```bash
FRAME_TEST_URL=http://127.0.0.1:3013 pnpm --filter @mythxengine/web frame:regression
```

Set `CHROME_PATH` if using an installed Chrome executable and
`FRAME_SCREENSHOT_DIR` to save desktop/mobile push screenshots. The regression
intercepts every API request and WebSocket, blocks foreign traffic and service
workers, and uses schema-validated synthetic frames. No provider or saved session
is used. The test exercises curated actions, selected shop intent, failed drafts,
modal keyboard focus, and late initial history.

The older empty PWA header can intercept top-row pointer clicks on branches
without #693; this regression uses keyboard history activation. That separate fix
removes the overlay. Responsive gameplay layout, reconnect/retry UI, and wizard
partial-creation recovery remain separate work.

The modal's presentation and focus flow still require human review in the built
app before this UI change is merged. Automated browser evidence is not recorded
as human acceptance.
