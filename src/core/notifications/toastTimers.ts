type TimerHandle = ReturnType<typeof setTimeout>;

const toastTimers = new Map<string, TimerHandle>();
const toastRemainingMs = new Map<string, number>();
const toastTimerStartedAt = new Map<string, number>();

export function clearToastTimer(toastId: string): void {
  const handle = toastTimers.get(toastId);
  if (handle !== undefined) {
    globalThis.clearTimeout(handle);
    toastTimers.delete(toastId);
  }
  toastRemainingMs.delete(toastId);
  toastTimerStartedAt.delete(toastId);
}

export function clearAllToastTimers(toastIds: Iterable<string>): void {
  for (const id of toastIds) {
    clearToastTimer(id);
  }
}

export function scheduleToastDismiss(
  toastId: string,
  durationMs: number,
  onDismiss: (toastId: string) => void
): void {
  clearToastTimer(toastId);
  if (durationMs <= 0) return;
  toastRemainingMs.set(toastId, durationMs);
  toastTimerStartedAt.set(toastId, Date.now());
  const handle = globalThis.setTimeout(() => {
    onDismiss(toastId);
  }, durationMs);
  toastTimers.set(toastId, handle);
}

export function pauseToastCountdown(toastId: string, defaultDurationMs: number): void {
  const handle = toastTimers.get(toastId);
  if (handle === undefined) return;
  globalThis.clearTimeout(handle);
  toastTimers.delete(toastId);
  const started = toastTimerStartedAt.get(toastId) ?? Date.now();
  const prevRem = toastRemainingMs.get(toastId) ?? defaultDurationMs;
  const elapsed = Date.now() - started;
  toastRemainingMs.set(toastId, Math.max(1200, prevRem - elapsed));
}

export function resumeToastCountdown(
  toastId: string,
  onDismiss: (toastId: string) => void
): void {
  const rem = toastRemainingMs.get(toastId) ?? 2500;
  scheduleToastDismiss(toastId, rem, onDismiss);
}
