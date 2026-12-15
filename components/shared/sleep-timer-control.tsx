"use client";

import * as React from "react";
import { MoonStar, Play, Check } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DEFAULT_SLEEP_SECONDS,
  SLEEP_TIMEOUT_EVENT,
  SLEEP_TIMEOUT_OPTIONS,
  readSleepTimeoutSeconds,
  triggerSleepModePreview,
  writeSleepTimeoutSeconds,
} from "@/lib/sleep-mode";

function subscribeSleepTimeout(cb: () => void) {
  window.addEventListener(SLEEP_TIMEOUT_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SLEEP_TIMEOUT_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function formatTimeoutLabel(seconds: number): string {
  if (seconds <= 0) return "Off";
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

export function SleepTimerControl() {
  const [open, setOpen] = React.useState(false);
  const seconds = React.useSyncExternalStore(
    subscribeSleepTimeout,
    readSleepTimeoutSeconds,
    () => DEFAULT_SLEEP_SECONDS,
  );
  const [customSeconds, setCustomSeconds] = React.useState<string>("");

  const handleSelect = (val: number) => {
    writeSleepTimeoutSeconds(val);
    setOpen(false);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(customSeconds));
    if (!Number.isFinite(parsed) || parsed < 3 || parsed > 600) return;
    writeSleepTimeoutSeconds(parsed);
    setCustomSeconds("");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title="Festive Sleep Mode Timer"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-stat-2/60 bg-surface/70 hover:bg-surface px-3 text-xs font-semibold text-foreground ring-2 ring-stat-2/25 shadow-xs transition-all"
          />
        }
      >
        <MoonStar className="size-4 text-foreground shrink-0" />
        <span className="hidden sm:inline font-mono">
          Sleep: {formatTimeoutLabel(seconds)}
        </span>
        <span className="sm:hidden font-mono">{formatTimeoutLabel(seconds)}</span>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-64 glass-panel border border-muted/30 backdrop-blur-xl rounded-2xl p-4 shadow-2xl space-y-3"
      >
        <div className="space-y-0.5">
          <div className="text-sm font-bold text-foreground">
            Festive Sleep Mode
          </div>
          <p className="text-xs text-muted-foreground">
            Auto-starts animated snow scene when idle. Saved on this device.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {SLEEP_TIMEOUT_OPTIONS.map((opt) => {
            const active = seconds === opt.seconds;
            return (
              <button
                key={opt.seconds}
                type="button"
                onClick={() => handleSelect(opt.seconds)}
                className={`flex items-center justify-center gap-1 h-9 rounded-xl text-xs font-semibold transition-all border ${active
                  ? "bg-foreground text-background border-foreground"
                  : "bg-surface/40 hover:bg-surface/80 text-foreground border-muted/25"
                  }`}
              >
                {active && <Check className="size-3" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleCustomSubmit} className="flex items-center gap-1.5">
          <input
            type="number"
            min={3}
            max={600}
            placeholder="Custom (sec)"
            value={customSeconds}
            onChange={(e) => setCustomSeconds(e.target.value)}
            className="h-9 w-full rounded-xl border border-muted/30 bg-surface/40 px-3 text-xs font-mono text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-foreground/50"
          />
          <button
            type="submit"
            disabled={!customSeconds}
            className="h-9 shrink-0 rounded-xl bg-surface/70 hover:bg-surface px-3 text-xs font-semibold text-foreground border border-muted/30 disabled:opacity-50"
          >
            Set
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setOpen(false);
            triggerSleepModePreview();
          }}
          className="flex w-full items-center justify-center gap-2 h-9 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-semibold transition-opacity"
        >
          <Play className="size-3.5" />
          <span>Preview Sleep Mode</span>
        </button>
      </PopoverContent>
    </Popover>
  );
}
