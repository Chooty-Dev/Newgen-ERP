export const SLEEP_TIMEOUT_STORAGE_KEY = "newgen-sleep-timeout";
export const SLEEP_TIMEOUT_EVENT = "newgen-sleep-timeout-change";
export const SLEEP_PREVIEW_EVENT = "newgen-sleep-preview";
export const DEFAULT_SLEEP_SECONDS = 10;

export const SLEEP_TIMEOUT_OPTIONS: Array<{ label: string; seconds: number }> = [
  { label: "10s", seconds: 10 },
  { label: "20s", seconds: 20 },
  { label: "30s", seconds: 30 },
  { label: "1m", seconds: 60 },
  { label: "Off", seconds: 0 },
];

export function readSleepTimeoutSeconds(): number {
  if (typeof window === "undefined") return DEFAULT_SLEEP_SECONDS;
  try {
    const raw = window.localStorage.getItem(SLEEP_TIMEOUT_STORAGE_KEY);
    if (raw === null) return DEFAULT_SLEEP_SECONDS;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_SLEEP_SECONDS;
    return parsed;
  } catch {
    return DEFAULT_SLEEP_SECONDS;
  }
}

export function writeSleepTimeoutSeconds(seconds: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SLEEP_TIMEOUT_STORAGE_KEY, String(seconds));
    window.dispatchEvent(
      new CustomEvent(SLEEP_TIMEOUT_EVENT, { detail: { seconds } }),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function triggerSleepModePreview(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SLEEP_PREVIEW_EVENT));
}
