let idleHandle: number | null = null;

export function scheduleIdlePreload(task: () => void, delayMs = 1200): () => void {
  const run = () => {
    const ric = window.requestIdleCallback as ((cb: () => void, options?: { timeout: number }) => number) | undefined;
    if (ric) {
      idleHandle = ric(task, { timeout: 2600 });
    } else {
      idleHandle = window.setTimeout(task, delayMs);
    }
  };
  const timer = window.setTimeout(run, delayMs);
  return () => {
    window.clearTimeout(timer);
    if (idleHandle !== null) {
      const cancel = window.cancelIdleCallback as ((id: number) => void) | undefined;
      if (cancel) cancel(idleHandle);
      else window.clearTimeout(idleHandle);
      idleHandle = null;
    }
  };
}
