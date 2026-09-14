# Standalone image job lifecycle

The in-process standalone image handler records each request in
`DATA_DIR/imagegen-jobs.sqlite`. A browser reconnect or reload sends
`IMAGEGEN_STATUS` with the request ID and receives the stored running, complete,
cancelled, or failed result. Terminal records are retained for seven days.
The authenticated WebSocket session owns the job and its session-media path;
payload session IDs cannot redirect writes. Request IDs are isolated by owner,
and progress is forwarded only to sockets for that owner. World-media writes
are allowed only when the socket itself is scoped to that world pack.

Provider and init-image fetches share one abort signal. The server deadline is
two minutes. A newly submitted browser request also has a bounded timer; if its
terminal event is missed, the browser requests stored status and fails with a
retryable timeout when the server does not answer.

Cancellation has an explicit commit boundary:

- While a job is `running`, cancellation atomically changes it to `cancelled`,
  aborts provider work, and prevents media persistence and completion events.
- Once the response has entered `committing`, completion wins. This avoids
  reporting an accepted cancellation after bytes may already have been saved.

If the app server restarts, any recorded `running` or `committing` job becomes a
retryable timeout. Stopping the handler does the same for running work before
aborting it, so a provider that ignores abort cannot publish bytes afterward.
Completed results remain queryable after restart. The production server admits
standalone pages through constrained, random `imagegen-<uuid>` session IDs and
allows only image-job commands on those virtual sessions. The
optional external Python image service receives server-owned correlation IDs;
the Node bridge restores the client request ID and authoritative session on
each reply, including when two sessions choose the same request ID. Its job
persistence and status recovery remain separate and are tracked by #752;
`IMAGEGEN_SIDECAR=true` does not use this in-process handler.
