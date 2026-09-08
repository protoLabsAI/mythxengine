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
