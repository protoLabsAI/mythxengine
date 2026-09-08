/** Launch-owned deadline; completion means the actual server closed. */
export function createNativeShutdownDeadline(force: () => void, timeoutMs = 5_000) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 5_000)
    throw new Error("Invalid native shutdown deadline");
  let started = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    begin(): boolean {
      if (started) return false;
      started = true;
      timer = setTimeout(force, timeoutMs);
      timer.unref();
      return true;
    },
    complete() {
      if (timer) clearTimeout(timer);
    },
  };
}

/** Install immediately after private bootstrap, before any preparation await.
 * EOF starts the hard deadline even if cleanup/server creation never happens. */
export function createNativeLifetimeShutdown(
  signal: AbortSignal,
  force: () => void,
  timeoutMs = 5_000
) {
  const deadline = createNativeShutdownDeadline(force, timeoutMs);
  let stopped = false;
  let cleanup: (() => void | Promise<void>) | undefined;
  let cleanupStarted = false;
  function runCleanup() {
    if (!stopped || !cleanup || cleanupStarted) return;
    cleanupStarted = true;
    // The deadline remains authoritative if cleanup rejects or never settles.
    void Promise.resolve()
      .then(cleanup)
      .catch(() => {});
  }
  function stop() {
    if (!stopped) {
      stopped = true;
      deadline.begin();
    }
    runCleanup();
  }
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();
  return {
    get stopped() {
      return stopped;
    },
    stop,
    attach(callback: () => void | Promise<void>) {
      if (cleanup) throw new Error("Native cleanup already attached");
      cleanup = callback;
      runCleanup();
    },
    complete() {
      deadline.complete();
      signal.removeEventListener("abort", stop);
    },
  };
}
