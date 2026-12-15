"use client";

import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "framer-motion";
import {
  type CSSProperties,
  type KeyboardEvent as RKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type CalendarEffect =
  | "snow"
  | "fireworks"
  | "confetti"
  | "hearts"
  | "bats"
  | "lights"
  | "colours"
  | "petals"
  | "balloons"
  | "prank"
  | "lanterns"
  | "crescent"
  | "candles"
  | "kites"
  | "eggs"
  | "bonfire"
  | "splash"
  | "glitter";

export type CalendarMoment = {
  /** 1 to 12 */
  month: number;
  day: number;
  /** only that year; leave it out for every year */
  year?: number;
  title: string;
  effect: CalendarEffect;
  /** the colour of its dot and icon */
  color?: string;
};

export type MagicCalendarProps = {
  /** someone's birthday, celebrated with balloons; month is 1 to 12 */
  birthday?: { month: number; day: number; name?: string } | null;
  /** more days to celebrate, added to the built-in ones */
  moments?: CalendarMoment[];
  /** 0 starts weeks on Sunday, 1 on Monday */
  weekStart?: 0 | 1;
  /** soft synthesised sounds for each celebration */
  sound?: boolean;
  /** 0 to 1 */
  volume?: number;
  autoplay?: boolean;
  className?: string;
};

// ───────────── sound: small synthesised notes, no audio files ─────────────

type Engine = { ctx: AudioContext; noise: AudioBuffer };
const ENGINE_KEY = "__uiSoundEngine";
const engine = () =>
  (globalThis as unknown as Record<string, Engine | undefined>)[ENGINE_KEY] ??
  null;

function unlockAudio() {
  const g = globalThis as unknown as Record<string, Engine | undefined>;
  const e = g[ENGINE_KEY];
  if (e) {
    if (e.ctx.state === "suspended") void e.ctx.resume();
    return;
  }
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  g[ENGINE_KEY] = { ctx, noise };
}

type NoteOpts = {
  at?: number;
  dur?: number;
  gain?: number;
  type?: OscillatorType;
  glide?: number;
  bell?: number;
};

type Sound = {
  note: (freq: number, o?: NoteOpts) => void;
  whoosh: (
    from: number,
    to: number,
    o?: { at?: number; dur?: number; gain?: number },
  ) => void;
  tick: (o?: { at?: number; freq?: number; gain?: number }) => void;
};

function useSound(enabled: boolean, volume: number): Sound {
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("keydown", unlockAudio, true);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
    };
  }, [enabled]);

  const on = useRef(enabled);
  const vol = useRef(Math.max(0, Math.min(1, volume)));

  useEffect(() => {
    on.current = enabled;
  }, [enabled]);

  useEffect(() => {
    vol.current = Math.max(0, Math.min(1, volume));
  }, [volume]);

  return useMemo(() => {
    const live = () => {
      const e = engine();
      return e && on.current && vol.current > 0 && e.ctx.state === "running"
        ? e
        : null;
    };
    const env = (
      ctx: AudioContext,
      t: number,
      peak: number,
      attack: number,
      dur: number,
    ) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      return g;
    };
    return {
      note(freq, o = {}) {
        const e = live();
        if (!e) return;
        const { ctx } = e;
        const t = ctx.currentTime + 0.01 + (o.at ?? 0);
        const dur = o.dur ?? 0.3;
        const peak = (o.gain ?? 0.14) * vol.current;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 7000;
        lp.connect(ctx.destination);
        const g = env(ctx, t, peak, 0.006, dur);
        g.connect(lp);
        const a = ctx.createOscillator();
        a.type = o.type ?? "sine";
        a.frequency.setValueAtTime(freq, t);
        if (o.glide)
          a.frequency.exponentialRampToValueAtTime(o.glide, t + dur * 0.6);
        a.connect(g);
        a.start(t);
        a.stop(t + dur + 0.05);
        const bell = o.bell ?? 0.25;
        if (bell > 0) {
          const g2 = env(ctx, t, peak * bell, 0.003, dur * 0.4);
          g2.connect(lp);
          const b = ctx.createOscillator();
          b.frequency.setValueAtTime(freq * 2.76, t);
          if (o.glide)
            b.frequency.exponentialRampToValueAtTime(
              o.glide * 2.76,
              t + dur * 0.6,
            );
          b.connect(g2);
          b.start(t);
          b.stop(t + dur * 0.4 + 0.05);
        }
      },
      whoosh(from, to, o = {}) {
        const e = live();
        if (!e) return;
        const { ctx, noise } = e;
        const t = ctx.currentTime + 0.01 + (o.at ?? 0);
        const dur = Math.min(0.95, o.dur ?? 0.4);
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 1.1;
        bp.frequency.setValueAtTime(from, t);
        bp.frequency.exponentialRampToValueAtTime(to, t + dur);
        const g = ctx.createGain();
        const peak = (o.gain ?? 0.08) * vol.current;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(
          Math.max(0.0002, peak),
          t + dur * 0.35,
        );
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(bp).connect(g).connect(ctx.destination);
        src.start(t, Math.random() * 0.3);
        src.stop(t + dur + 0.05);
      },
      tick(o = {}) {
        const e = live();
        if (!e) return;
        const { ctx, noise } = e;
        const t = ctx.currentTime + 0.005 + (o.at ?? 0);
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = o.freq ?? 3200;
        bp.Q.value = 4;
        const g = env(ctx, t, (o.gain ?? 0.09) * vol.current, 0.001, 0.03);
        src.connect(bp).connect(g).connect(ctx.destination);
        src.start(t, Math.random() * 0.5);
        src.stop(t + 0.05);
      },
    } satisfies Sound;
  }, []);
}

const I = {
  prev: "M165.66 202.34a8 8 0 0 1-11.32 11.32l-80-80a8 8 0 0 1 0-11.32l80-80a8 8 0 0 1 11.32 11.32L91.31 128Z",
  next: "m181.66 133.66l-80 80a8 8 0 0 1-11.32-11.32L164.69 128L90.34 53.66a8 8 0 0 1 11.32-11.32l80 80a8 8 0 0 1 0 11.32",
  again:
    "M224 128a96 96 0 0 1-94.71 96H128a95.38 95.38 0 0 1-65.9-26.2a8 8 0 0 1 11-11.63a80 80 0 1 0-1.67-114.78a3 3 0 0 1-.26.25L44.59 96H72a8 8 0 0 1 0 16H24a8 8 0 0 1-8-8V56a8 8 0 0 1 16 0v29.8L60.25 60A96 96 0 0 1 224 128",
};

const D = {
  tree: [
    ["m32 192l56-72H48l80-104l80 104h-40l56 72Z", 0.2],
    [
      "M230.31 187.09L184.36 128H208a8 8 0 0 0 6.34-12.88l-80-104a8 8 0 0 0-12.68 0l-80 104A8 8 0 0 0 48 128h23.64l-45.95 59.09A8 8 0 0 0 32 200h88v40a8 8 0 0 0 16 0v-40h88a8 8 0 0 0 6.31-12.91M48.36 184l46-59.09A8 8 0 0 0 88 112H64.25L128 29.12L191.75 112H168a8 8 0 0 0-6.31 12.91L207.64 184Z",
      1,
    ],
  ],
  champagne: [
    [
      "M120 176c-44.7 0-43.7-57.87-35.8-104h71.6c7.9 46.13 8.9 104-35.8 104",
      0.2,
    ],
    [
      "M149.91 13.53A8 8 0 0 0 142.3 8H97.71a8 8 0 0 0-7.61 5.53a451 451 0 0 0-14.21 59.7c-7.26 44.25-4.35 75.76 8.65 93.66A40 40 0 0 0 112 183.42V232H96a8 8 0 1 0 0 16h48a8 8 0 0 0 0-16h-16v-48.58a39.94 39.94 0 0 0 27.46-16.53c13-17.9 15.92-49.41 8.66-93.66a451 451 0 0 0-14.21-59.7M103.59 24h32.83c3.06 10.19 6.77 24.42 9.8 40H93.8c3.03-15.58 6.73-29.81 9.79-40m38.93 133.48C137.38 164.56 130 168 120 168s-17.37-3.44-22.51-10.51C85.9 141.54 86.55 110 91 80h58c4.47 30 5.12 61.52-6.48 77.48M232 52a12 12 0 1 1-12-12a12 12 0 0 1 12 12m-48-32a12 12 0 1 1 12 12a12 12 0 0 1-12-12m24 80a12 12 0 1 1-12-12a12 12 0 0 1 12 12",
      1,
    ],
  ],
  confetti: [
    [
      "m58.89 154.89l42.22 42.22l-50.63 18.4a7.79 7.79 0 0 1-10-10Zm138.82-4.72l-91.88-91.88A7.79 7.79 0 0 0 93 61.14l-14.9 41l75.82 75.82l41-14.9a7.79 7.79 0 0 0 2.79-12.89",
      0.2,
    ],
    [
      "M111.49 52.63a15.8 15.8 0 0 0-26 5.77L33 202.78A15.83 15.83 0 0 0 47.76 224a16 16 0 0 0 5.46-1l144.37-52.5a15.8 15.8 0 0 0 5.78-26Zm-8.33 135.21l-35-35l13.16-36.21l58.05 58.05Zm-55 20l14-38.41l24.45 24.45ZM156 168.64L87.36 100l13-35.87l91.43 91.43ZM160 72a37.8 37.8 0 0 1 3.84-15.58C169.14 45.83 179.14 40 192 40c6.7 0 11-2.29 13.65-7.21a22 22 0 0 0 2.35-8.85a8 8 0 0 1 16 .06c0 12.86-8.52 32-32 32c-6.7 0-11 2.29-13.65 7.21a22 22 0 0 0-2.35 8.85a8 8 0 0 1-16-.06m-24-32V16a8 8 0 0 1 16 0v24a8 8 0 0 1-16 0m101.66 82.34a8 8 0 1 1-11.32 11.31l-16-16a8 8 0 0 1 11.32-11.32Zm4.87-42.75l-24 8a8 8 0 0 1-5.06-15.18l24-8a8 8 0 0 1 5.06 15.18",
      1,
    ],
  ],
  heart: [
    [
      "M232 102c0 66-104 122-104 122S24 168 24 102a54 54 0 0 1 54-54c22.59 0 41.94 12.31 50 32c8.06-19.69 27.41-32 50-32a54 54 0 0 1 54 54",
      0.2,
    ],
    [
      "M178 40c-20.65 0-38.73 8.88-50 23.89C116.73 48.88 98.65 40 78 40a62.07 62.07 0 0 0-62 62c0 70 103.79 126.66 108.21 129a8 8 0 0 0 7.58 0C136.21 228.66 240 172 240 102a62.07 62.07 0 0 0-62-62m-50 174.8c-18.26-10.64-96-59.11-96-112.8a46.06 46.06 0 0 1 46-46c19.45 0 35.78 10.36 42.6 27a8 8 0 0 0 14.8 0c6.82-16.67 23.15-27 42.6-27a46.06 46.06 0 0 1 46 46c0 53.61-77.76 102.15-96 112.8",
      1,
    ],
  ],
  palette: [
    [
      "M224 127.17a96.5 96.5 0 0 1-2.39 22.18a24 24 0 0 1-23.4 18.65H152a24 24 0 0 0-24 24a24 24 0 0 1-32 22.61c-37.27-13.17-64-44.8-64-86.61a96 96 0 0 1 95-96c52.84-.53 96.55 42.35 97 95.17",
      0.2,
    ],
    [
      "M200.77 53.89A103.27 103.27 0 0 0 128 24h-1.07A104 104 0 0 0 24 128c0 43 26.58 79.06 69.36 94.17A32 32 0 0 0 136 192a16 16 0 0 1 16-16h46.21a31.81 31.81 0 0 0 31.2-24.88a104.4 104.4 0 0 0 2.59-24a103.28 103.28 0 0 0-31.23-73.23m13 93.71a15.89 15.89 0 0 1-15.56 12.4H152a32 32 0 0 0-32 32a16 16 0 0 1-21.31 15.07C62.49 194.3 40 164 40 128a88 88 0 0 1 87.09-88h.9a88.35 88.35 0 0 1 88 87.25a89 89 0 0 1-2.18 20.35ZM140 76a12 12 0 1 1-12-12a12 12 0 0 1 12 12m-44 24a12 12 0 1 1-12-12a12 12 0 0 1 12 12m0 56a12 12 0 1 1-12-12a12 12 0 0 1 12 12m88-56a12 12 0 1 1-12-12a12 12 0 0 1 12 12",
      1,
    ],
  ],
  tulip: [
    [
      "M169.23 66A80 80 0 0 0 128 136a80 80 0 0 0-41.23-70C100 38 128 24 128 24s28 14 41.23 42",
      0.2,
    ],
    [
      "M208 48a87.5 87.5 0 0 0-35.36 7.43c-15.1-25.37-39.92-38-41.06-38.59a8 8 0 0 0-7.16 0c-1.14.58-26 13.22-41.06 38.59A87.5 87.5 0 0 0 48 48a8 8 0 0 0-8 8v40a88.11 88.11 0 0 0 80 87.63v35.43l-36.42-18.22a8 8 0 1 0-7.16 14.32l48 24a8 8 0 0 0 7.16 0l48-24a8 8 0 0 0-7.16-14.32L136 219.06v-35.43A88.11 88.11 0 0 0 216 96V56a8 8 0 0 0-8-8m-80-14.79c6.65 4.08 21.08 14.19 30.64 30A88.46 88.46 0 0 0 128 99.36a88.4 88.4 0 0 0-30.64-36.17c9.57-15.79 23.99-25.9 30.64-29.98M56 96V64.44A72.1 72.1 0 0 1 120 136v31.56A72.1 72.1 0 0 1 56 96m144 0a72.1 72.1 0 0 1-64 71.56V136a72.1 72.1 0 0 1 64-71.56Z",
      1,
    ],
  ],
  wink: [
    ["M224 128a96 96 0 1 1-96-96a96 96 0 0 1 96 96", 0.2],
    [
      "M128 24a104 104 0 1 0 104 104A104.11 104.11 0 0 0 128 24m0 192a88 88 0 1 1 88-88a88.1 88.1 0 0 1-88 88M80 108a12 12 0 1 1 12 12a12 12 0 0 1-12-12m104 0a8 8 0 0 1-8 8h-24a8 8 0 0 1 0-16h24a8 8 0 0 1 8 8m-9.08 48c-10.29 17.79-27.39 28-46.92 28s-36.63-10.2-46.92-28a8 8 0 1 1 13.84-8c7.47 12.91 19.21 20 33.08 20s25.61-7.1 33.08-20a8 8 0 1 1 13.84 8",
      1,
    ],
  ],
  ghost: [
    [
      "M216 120v96l-29.33-24l-29.34 24L128 192l-29.33 24l-29.34-24L40 216v-96a88 88 0 0 1 176 0",
      0.2,
    ],
    [
      "M112 116a12 12 0 1 1-12-12a12 12 0 0 1 12 12m44-12a12 12 0 1 0 12 12a12 12 0 0 0-12-12m68 16v96a8 8 0 0 1-13.07 6.19l-24.26-19.85l-24.27 19.85a8 8 0 0 1-10.13 0L128 202.34l-24.27 19.85a8 8 0 0 1-10.13 0l-24.27-19.85l-24.26 19.85A8 8 0 0 1 32 216v-96a96 96 0 0 1 192 0m-16 0a80 80 0 0 0-160 0v79.12l16.27-13.31a8 8 0 0 1 10.13 0l24.27 19.85l24.26-19.85a8 8 0 0 1 10.14 0l24.26 19.85l24.27-19.85a8 8 0 0 1 10.13 0L208 199.12Z",
      1,
    ],
  ],
  lotus: [
    [
      "M128 200c-15.37 0-40.77-.18-70-17.64S19.31 143 16.28 131.82a7.94 7.94 0 0 1 5.46-9.82a69.6 69.6 0 0 1 30.82-.64c-7.63-23.88-4-42.44-1-51.71A8.2 8.2 0 0 1 61 64.18C68.56 65.79 81.28 70 94.6 80.8a108.5 108.5 0 0 0-6.6 38.38C88 178 128 200 128 200m106.26-78a69.6 69.6 0 0 0-30.82-.64c7.63-23.88 4-42.44 1-51.71a8.2 8.2 0 0 0-9.44-5.47c-7.52 1.61-20.24 5.8-33.56 16.62a108.5 108.5 0 0 1 6.56 38.38C168 178 128 200 128 200c15.37 0 40.77-.18 70-17.64s38.69-39.34 41.72-50.54a7.94 7.94 0 0 0-5.46-9.82",
      0.2,
    ],
    [
      "M245.83 121.63a15.53 15.53 0 0 0-9.52-7.33a73.5 73.5 0 0 0-22.17-2.22c4-19.85 1-35.55-2.06-44.86a16.15 16.15 0 0 0-18.79-10.88a85.5 85.5 0 0 0-28.55 12.12a94.6 94.6 0 0 0-27.11-33.25a16.05 16.05 0 0 0-19.26 0a94.5 94.5 0 0 0-27.11 33.25a85.5 85.5 0 0 0-28.55-12.12a16.15 16.15 0 0 0-18.79 10.88c-3 9.31-6 25-2.06 44.86a73.5 73.5 0 0 0-22.17 2.22a15.53 15.53 0 0 0-9.52 7.33a16 16 0 0 0-1.6 12.27c3.39 12.57 13.8 36.48 45.33 55.32S113.13 208 128.05 208s42.67 0 74-18.78c31.53-18.84 41.94-42.75 45.33-55.32a16 16 0 0 0-1.55-12.27M59.14 72.14a.2.2 0 0 1 .23-.15a70.4 70.4 0 0 1 25.81 11.67A118.7 118.7 0 0 0 80 119.17c0 18.74 3.77 34 9.11 46.28A123.6 123.6 0 0 1 69.57 140C51.55 108.62 55.3 84 59.14 72.14m3 103.35C35.47 159.57 26.82 140.05 24 129.7a59.8 59.8 0 0 1 22.5-1.17a129 129 0 0 0 9.15 19.41a142.3 142.3 0 0 0 34 39.56a115 115 0 0 1-27.55-12.01ZM128 190.4c-9.33-6.94-32-28.23-32-71.23C96 76.7 118.38 55.24 128 48c9.62 7.26 32 28.72 32 71.19c0 42.98-22.67 64.27-32 71.21m42.82-106.74A70.4 70.4 0 0 1 196.63 72a.2.2 0 0 1 .23.15c3.84 11.85 7.59 36.47-10.43 67.85a123.3 123.3 0 0 1-19.54 25.48c5.34-12.26 9.11-27.54 9.11-46.28a118.7 118.7 0 0 0-5.18-35.54M232 129.72c-2.77 10.25-11.4 29.81-38.09 45.77a115 115 0 0 1-27.55 12a142.3 142.3 0 0 0 34-39.56a129 129 0 0 0 9.15-19.41a59.7 59.7 0 0 1 22.49 1.19Z",
      1,
    ],
  ],
  cake: [
    [
      "M104 48c0-24 24-40 24-40s24 16 24 40a24 24 0 0 1-48 0m104 48H48a16 16 0 0 0-16 16v23.33c0 17.44 13.67 32.18 31.1 32.66A32 32 0 0 0 96 136a32 32 0 0 0 64 0a32 32 0 0 0 32.9 32c17.43-.48 31.1-15.22 31.1-32.66V112a16 16 0 0 0-16-16",
      0.2,
    ],
    [
      "M232 112a24 24 0 0 0-24-24h-72v-9a32.06 32.06 0 0 0 24-31c0-28-26.44-45.91-27.56-46.66a8 8 0 0 0-8.88 0C122.44 2.09 96 20 96 48a32.06 32.06 0 0 0 24 31v9H48a24 24 0 0 0-24 24v23.33a40.84 40.84 0 0 0 8 24.24V200a24 24 0 0 0 24 24h144a24 24 0 0 0 24-24v-40.43a40.84 40.84 0 0 0 8-24.24ZM112 48c0-13.57 10-24.46 16-29.79c6 5.33 16 16.22 16 29.79a16 16 0 0 1-32 0m-72 64a8 8 0 0 1 8-8h160a8 8 0 0 1 8 8v23.33c0 13.25-10.46 24.31-23.32 24.66A24 24 0 0 1 168 136a8 8 0 0 0-16 0a24 24 0 0 1-48 0a8 8 0 0 0-16 0a24 24 0 0 1-24.68 24C50.46 159.64 40 148.58 40 135.33Zm160 96H56a8 8 0 0 1-8-8v-27.44A38.8 38.8 0 0 0 62.88 176a39.7 39.7 0 0 0 29-11.31A40.4 40.4 0 0 0 96 160a40 40 0 0 0 64 0a40.4 40.4 0 0 0 4.13 4.67A39.67 39.67 0 0 0 192 176h1.14a38.8 38.8 0 0 0 14.86-3.44V200a8 8 0 0 1-8 8",
      1,
    ],
  ],
  moonStars: [
    [
      "M210.69 158.18A88 88 0 1 1 97.82 45.31A96.08 96.08 0 0 0 192 160a97 97 0 0 0 18.69-1.82",
      0.2,
    ],
    [
      "M240 96a8 8 0 0 1-8 8h-16v16a8 8 0 0 1-16 0v-16h-16a8 8 0 0 1 0-16h16V72a8 8 0 0 1 16 0v16h16a8 8 0 0 1 8 8m-96-40h8v8a8 8 0 0 0 16 0v-8h8a8 8 0 0 0 0-16h-8v-8a8 8 0 0 0-16 0v8h-8a8 8 0 0 0 0 16m72.77 97a8 8 0 0 1 1.43 8A96 96 0 1 1 95.07 37.8a8 8 0 0 1 10.6 9.06a88.07 88.07 0 0 0 103.47 103.47a8 8 0 0 1 7.63 2.67m-19.39 14.88c-1.79.09-3.59.14-5.38.14A104.11 104.11 0 0 1 88 64c0-1.79 0-3.59.14-5.38a80 80 0 1 0 109.24 109.24Z",
      1,
    ],
  ],
  moon: [
    [
      "M227.89 147.89A96 96 0 1 1 108.11 28.11a96.09 96.09 0 0 0 119.78 119.78",
      0.2,
    ],
    [
      "M233.54 142.23a8 8 0 0 0-8-2a88.08 88.08 0 0 1-109.8-109.8a8 8 0 0 0-10-10a104.84 104.84 0 0 0-52.91 37A104 104 0 0 0 136 224a103.1 103.1 0 0 0 62.52-20.88a104.84 104.84 0 0 0 37-52.91a8 8 0 0 0-1.98-7.98m-44.64 48.11A88 88 0 0 1 65.66 67.11a89 89 0 0 1 31.4-26A106 106 0 0 0 96 56a104.11 104.11 0 0 0 104 104a106 106 0 0 0 14.92-1.06a89 89 0 0 1-26.02 31.4",
      1,
    ],
  ],
  star: [
    [
      "m192 128l32 56h-64l-32 56l-32-56H32l32-56l-32-56h64l32-56l32 56h64Z",
      0.2,
    ],
    [
      "M201.21 128L231 76a8 8 0 0 0-7-12h-59.35L135 12a8 8 0 0 0-13.9 0L91.33 64H32a8 8 0 0 0-6.95 12l29.72 52l-29.72 52a8 8 0 0 0 7 12h59.28l29.72 52a8 8 0 0 0 13.9 0l29.7-52H224a8 8 0 0 0 7-12Zm9-48L192 111.88L173.79 80Zm-27.42 48l-27.42 48h-54.75L73.2 128l27.42-48h54.75ZM128 32.12L146.22 64h-36.45ZM45.78 80h36.41L64 111.88Zm0 95.92L64 144.12L82.19 176ZM128 223.88L109.77 192h36.45ZM173.79 176L192 144.12L210.21 176Z",
      1,
    ],
  ],
  egg: [
    ["M208 152a80 80 0 0 1-160 0c0-64 48-128 80-128s80 64 80 128", 0.2],
    [
      "M186.66 59.56C168.47 32.29 146.54 16 128 16S87.53 32.29 69.34 59.56C50.7 87.54 40 121.23 40 152a88 88 0 0 0 176 0c0-30.77-10.7-64.46-29.34-92.44M128 224a72.08 72.08 0 0 1-72-72c0-27.69 9.72-58.15 26.66-83.56C97.19 46.64 115.41 32 128 32s30.81 14.64 45.34 36.44C190.28 93.85 200 124.31 200 152a72.08 72.08 0 0 1-72 72",
      1,
    ],
  ],
  fire: [
    [
      "M208 144a80 80 0 0 1-160 0c0-30.57 14.42-58.26 31-80l33 32l26.27-72C159.86 41.92 208 88.15 208 144",
      0.2,
    ],
    [
      "M183.89 153.34a57.6 57.6 0 0 1-46.56 46.55a9 9 0 0 1-1.33.11a8 8 0 0 1-1.32-15.89c16.57-2.79 30.63-16.85 33.44-33.45a8 8 0 0 1 15.78 2.68ZM216 144a88 88 0 0 1-176 0c0-27.92 11-56.47 32.66-84.85a8 8 0 0 1 11.93-.89l24.12 23.41l22-60.41a8 8 0 0 1 12.63-3.41C165.21 36 216 84.55 216 144m-16 0c0-46.09-35.79-85.92-58.21-106.33l-22.27 61.07a8 8 0 0 1-13.09 3L80.06 76.16C64.09 99.21 56 122 56 144a72 72 0 0 0 144 0",
      1,
    ],
  ],
  flag: [
    ["M224 56v120c-64 55.43-112-55.43-176 0V56c64-55.43 112 55.43 176 0", 0.2],
    [
      "M42.76 50A8 8 0 0 0 40 56v168a8 8 0 0 0 16 0v-44.23c26.79-21.16 49.87-9.75 76.45 3.41c16.4 8.11 34.06 16.85 53 16.85c13.93 0 28.54-4.75 43.82-18a8 8 0 0 0 2.76-6V56a8 8 0 0 0-13.27-6c-28 24.23-51.72 12.49-79.21-1.12C111.07 34.76 78.78 18.79 42.76 50M216 172.25c-26.79 21.16-49.87 9.74-76.45-3.41c-25-12.35-52.81-26.13-83.55-8.4V59.79c26.79-21.16 49.87-9.75 76.45 3.4c25 12.35 52.82 26.13 83.55 8.4Z",
      1,
    ],
  ],
  globe: [
    [
      "M213.09 172.48a96 96 0 0 1-80.41 51.41l3.17-16.44a8 8 0 0 0-2-6.95l-19.74-20.33a8 8 0 0 1-1.44-8.69l13.7-30.74a8 8 0 0 1 8.38-4.67l22.82 3.08a8.1 8.1 0 0 1 3.12 1.11ZM116.71 95L129 88.24a7.5 7.5 0 0 0 1.5-1.07l26.91-24.33A8 8 0 0 0 159 53l-10.5-18.81A96.6 96.6 0 0 0 128 32a95.6 95.6 0 0 0-60.22 21.23L56 81.08a8 8 0 0 0-.12 5.92l11.5 30.67a8 8 0 0 0 5.81 5l2.69.58L89.2 100a8 8 0 0 1 6.94-4h16.71a7.9 7.9 0 0 0 3.86-1",
      0.2,
    ],
    [
      "M128 24a104 104 0 1 0 104 104A104.11 104.11 0 0 0 128 24m88 104a87.6 87.6 0 0 1-6.4 32.94l-44.7-27.49a15.9 15.9 0 0 0-6.24-2.23l-22.82-3.08a16.11 16.11 0 0 0-16 7.86h-8.72l-3.8-7.86a15.91 15.91 0 0 0-11-8.67l-8-1.73L96.14 104h16.71a16.06 16.06 0 0 0 7.73-2l12.25-6.76a16.6 16.6 0 0 0 3-2.14l26.91-24.34A15.93 15.93 0 0 0 166 49.1l-.36-.65A88.11 88.11 0 0 1 216 128m-72.69-86.66L152 56.9l-26.91 24.34L112.85 88H96.14a16 16 0 0 0-13.88 8l-8.73 15.23l-10.15-27.04l10.94-25.87a87.87 87.87 0 0 1 69-17ZM40 128a87.5 87.5 0 0 1 8.54-37.8l11.34 30.27a16 16 0 0 0 11.62 10l21.43 4.61l3.81 7.92a16.09 16.09 0 0 0 14.4 9h1.48l-7.23 16.23a16 16 0 0 0 2.86 17.37l.14.14l19.61 20.2l-1.94 10A88.11 88.11 0 0 1 40 128m102.58 86.78l1.13-5.81a16.09 16.09 0 0 0-4-13.9a2 2 0 0 1-.14-.14L120 174.74L133.7 144l22.82 3.08l45.72 28.12a88.18 88.18 0 0 1-59.66 39.58",
      1,
    ],
  ],
  pray: [
    [
      "M229.66 197L197 229.66a8 8 0 0 1-11.31 0l-18.35-18.35l44-44l18.35 18.35a8 8 0 0 1-.03 11.34M26.34 185.66a8 8 0 0 0 0 11.31L59 229.66a8 8 0 0 0 11.31 0l18.35-18.35l-44-44Z",
      0.2,
    ],
    [
      "m235.32 180l-36.24-36.25l-36.46-120.29A21.76 21.76 0 0 0 128 12.93a21.76 21.76 0 0 0-34.62 10.53l-36.46 120.3L20.68 180a16 16 0 0 0 0 22.62l32.69 32.69a16 16 0 0 0 22.63 0L124.28 187a41 41 0 0 0 3.72-4.29a41 41 0 0 0 3.72 4.29L180 235.32a16 16 0 0 0 22.63 0l32.69-32.69a16 16 0 0 0 0-22.63M64.68 224L32 191.32l12.69-12.69l32.69 32.69ZM120 158.75a23.85 23.85 0 0 1-7 17L88.68 200L56 167.32l13.65-13.66a8 8 0 0 0 2-3.34l37-122.22A5.78 5.78 0 0 1 120 29.78Zm23 17a23.85 23.85 0 0 1-7-17v-129a5.78 5.78 0 0 1 11.31-1.68l37 122.22a8 8 0 0 0 2 3.34l14.49 14.49l-33.4 32ZM191.32 224l-12.56-12.57l33.39-32L224 191.32Z",
      1,
    ],
  ],
  sun: [
    ["M184 128a56 56 0 1 1-56-56a56 56 0 0 1 56 56", 0.2],
    [
      "M120 40V16a8 8 0 0 1 16 0v24a8 8 0 0 1-16 0m72 88a64 64 0 1 1-64-64a64.07 64.07 0 0 1 64 64m-16 0a48 48 0 1 0-48 48a48.05 48.05 0 0 0 48-48M58.34 69.66a8 8 0 0 0 11.32-11.32l-16-16a8 8 0 0 0-11.32 11.32Zm0 116.68l-16 16a8 8 0 0 0 11.32 11.32l16-16a8 8 0 0 0-11.32-11.32M192 72a8 8 0 0 0 5.66-2.34l16-16a8 8 0 0 0-11.32-11.32l-16 16A8 8 0 0 0 192 72m5.66 114.34a8 8 0 0 0-11.32 11.32l16 16a8 8 0 0 0 11.32-11.32ZM48 128a8 8 0 0 0-8-8H16a8 8 0 0 0 0 16h24a8 8 0 0 0 8-8m80 80a8 8 0 0 0-8 8v24a8 8 0 0 0 16 0v-24a8 8 0 0 0-8-8m112-88h-24a8 8 0 0 0 0 16h24a8 8 0 0 0 0-16",
      1,
    ],
  ],
  handHeart: [
    [
      "M16 152h32v56H16a8 8 0 0 1-8-8v-40a8 8 0 0 1 8-8M192.54 40A39.12 39.12 0 0 0 156 64a39.12 39.12 0 0 0-36.54-24C97.67 40 80 58.31 80 80c0 14.56 7 27.71 16.73 40H140a20 20 0 0 1 0 40h4l37.78-8.68C203.82 135.07 232 109.23 232 80c0-21.69-17.67-40-39.46-40",
      0.2,
    ],
    [
      "M230.33 141.06a24.34 24.34 0 0 0-18.61-4.77C230.5 117.33 240 98.48 240 80c0-26.47-21.29-48-47.46-48A47.58 47.58 0 0 0 156 48.75A47.58 47.58 0 0 0 119.46 32C93.29 32 72 53.53 72 80c0 11 3.24 21.69 10.06 33a31.87 31.87 0 0 0-14.75 8.4L44.69 144H16a16 16 0 0 0-16 16v40a16 16 0 0 0 16 16h104a8 8 0 0 0 1.94-.24l64-16a7 7 0 0 0 1.19-.4L226 182.82l.44-.2a24.6 24.6 0 0 0 3.93-41.56ZM119.46 48a31.15 31.15 0 0 1 29.14 19a8 8 0 0 0 14.8 0a31.15 31.15 0 0 1 29.14-19C209.59 48 224 62.65 224 80c0 19.51-15.79 41.58-45.66 63.9l-11.09 2.55A28 28 0 0 0 140 112h-39.32C92.05 100.36 88 90.12 88 80c0-17.35 14.41-32 31.46-32M16 160h24v40H16Zm203.43 8.21l-38 16.18L119 200H56v-44.69l22.63-22.62A15.86 15.86 0 0 1 89.94 128H140a12 12 0 0 1 0 24h-28a8 8 0 0 0 0 16h32a8.3 8.3 0 0 0 1.79-.2l67-15.41l.31-.08a8.6 8.6 0 0 1 6.3 15.9Z",
      1,
    ],
  ],
  gift: [
    ["M208 128v72a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8v-72Z", 0.2],
    [
      "M216 72h-35.08c.39-.33.79-.65 1.17-1A29.53 29.53 0 0 0 192 49.57A32.62 32.62 0 0 0 158.44 16A29.53 29.53 0 0 0 137 25.91a55 55 0 0 0-9 14.48a55 55 0 0 0-9-14.48A29.53 29.53 0 0 0 97.56 16A32.62 32.62 0 0 0 64 49.57A29.53 29.53 0 0 0 73.91 71c.38.33.78.65 1.17 1H40a16 16 0 0 0-16 16v32a16 16 0 0 0 16 16v64a16 16 0 0 0 16 16h144a16 16 0 0 0 16-16v-64a16 16 0 0 0 16-16V88a16 16 0 0 0-16-16m-67-35.49a13.7 13.7 0 0 1 10-4.5h.49A16.62 16.62 0 0 1 176 49.08a13.7 13.7 0 0 1-4.5 10c-9.49 8.4-25.24 11.36-35 12.4c1.2-10.59 4.5-25.98 12.5-34.97m-64.09.36A16.63 16.63 0 0 1 96.59 32h.49a13.7 13.7 0 0 1 10 4.5c8.39 9.48 11.35 25.2 12.39 34.92c-9.72-1-25.44-4-34.92-12.39a13.7 13.7 0 0 1-4.5-10a16.6 16.6 0 0 1 4.82-12.16ZM40 88h80v32H40Zm16 48h64v64H56Zm144 64h-64v-64h64Zm16-80h-80V88h80z",
      1,
    ],
  ],
  female: [
    ["M200 96a72 72 0 1 1-72-72a72 72 0 0 1 72 72", 0.2],
    [
      "M208 96a80 80 0 1 0-88 79.6V200H88a8 8 0 0 0 0 16h32v24a8 8 0 0 0 16 0v-24h32a8 8 0 0 0 0-16h-32v-24.4A80.11 80.11 0 0 0 208 96M64 96a64 64 0 1 1 64 64a64.07 64.07 0 0 1-64-64",
      1,
    ],
  ],
  flower: [
    [
      "M206.35 136.29c-8.87-5.13-24.46-7.38-39.4-8.29c14.94-.91 30.53-3.16 39.4-8.29a32 32 0 1 0-32-55.42c-8.87 5.12-18.61 17.48-26.87 30C154.17 80.87 160 66.25 160 56a32 32 0 0 0-64 0c0 10.25 5.83 24.87 12.52 38.26c-8.26-12.49-18-24.85-26.87-30a32 32 0 1 0-32 55.42c8.87 5.13 24.46 7.38 39.4 8.29c-14.94.91-30.53 3.16-39.4 8.29a32 32 0 1 0 32 55.42c8.87-5.12 18.61-17.48 26.87-30C101.83 175.13 96 189.75 96 200a32 32 0 0 0 64 0c0-10.25-5.83-24.87-12.52-38.26c8.26 12.49 18 24.85 26.87 30a32 32 0 1 0 32-55.42ZM155.71 144a32 32 0 1 1 4.29-16a31.74 31.74 0 0 1-4.29 16",
      0.2,
    ],
    [
      "M210.35 129.36c-.81-.47-1.7-.92-2.62-1.36c.92-.44 1.81-.89 2.62-1.36a40 40 0 1 0-40-69.28c-.81.47-1.65 1-2.48 1.59c.08-1 .13-2 .13-3a40 40 0 0 0-80 0c0 .94 0 1.94.13 3c-.83-.57-1.67-1.12-2.48-1.59a40 40 0 1 0-40 69.28c.81.47 1.7.92 2.62 1.36c-.92.44-1.81.89-2.62 1.36a40 40 0 1 0 40 69.28c.81-.47 1.65-1 2.48-1.59c-.08 1-.13 2-.13 2.95a40 40 0 0 0 80 0c0-.94-.05-1.94-.13-2.95c.83.57 1.67 1.12 2.48 1.59a39.8 39.8 0 0 0 19.94 5.36a40.4 40.4 0 0 0 10.42-1.38a40 40 0 0 0 9.64-73.28ZM104 128a24 24 0 1 1 24 24a24 24 0 0 1-24-24m74.35-56.79a24 24 0 1 1 24 41.57c-6.27 3.63-18.61 6.13-35.16 7.19a40 40 0 0 0-12.66-21.87c9.2-13.82 17.55-23.26 23.82-26.89M128 32a24 24 0 0 1 24 24c0 7.24-4 19.19-11.36 34.06a39.8 39.8 0 0 0-25.28 0C108 75.19 104 63.24 104 56a24 24 0 0 1 24-24M44.86 80a24 24 0 0 1 32.79-8.79c6.27 3.63 14.62 13.07 23.82 26.89A40 40 0 0 0 88.81 120c-16.55-1.06-28.89-3.56-35.16-7.18A24 24 0 0 1 44.86 80m32.79 104.79a24 24 0 1 1-24-41.57c6.27-3.63 18.61-6.13 35.16-7.19a40 40 0 0 0 12.66 21.87c-9.2 13.82-17.55 23.26-23.82 26.89M128 224a24 24 0 0 1-24-24c0-7.24 4-19.19 11.36-34.06a39.8 39.8 0 0 0 25.28 0C148 180.81 152 192.76 152 200a24 24 0 0 1-24 24m83.14-48a24 24 0 0 1-32.79 8.79c-6.27-3.63-14.62-13.07-23.82-26.89a40 40 0 0 0 12.66-21.9c16.55 1.06 28.89 3.56 35.16 7.18a24 24 0 0 1 8.79 32.82",
      1,
    ],
  ],
  sparkle: [
    [
      "m194.82 151.43l-55.09 20.3l-20.3 55.09a7.92 7.92 0 0 1-14.86 0l-20.3-55.09l-55.09-20.3a7.92 7.92 0 0 1 0-14.86l55.09-20.3l20.3-55.09a7.92 7.92 0 0 1 14.86 0l20.3 55.09l55.09 20.3a7.92 7.92 0 0 1 0 14.86",
      0.2,
    ],
    [
      "M197.58 129.06L146 110l-19-51.62a15.92 15.92 0 0 0-29.88 0L78 110l-51.62 19a15.92 15.92 0 0 0 0 29.88L78 178l19 51.62a15.92 15.92 0 0 0 29.88 0L146 178l51.62-19a15.92 15.92 0 0 0 0-29.88ZM137 164.22a8 8 0 0 0-4.74 4.74L112 223.85L91.78 169a8 8 0 0 0-4.78-4.78L32.15 144L87 123.78a8 8 0 0 0 4.78-4.78L112 64.15L132.22 119a8 8 0 0 0 4.74 4.74L191.85 144ZM144 40a8 8 0 0 1 8-8h16V16a8 8 0 0 1 16 0v16h16a8 8 0 0 1 0 16h-16v16a8 8 0 0 1-16 0V48h-16a8 8 0 0 1-8-8m104 48a8 8 0 0 1-8 8h-8v8a8 8 0 0 1-16 0v-8h-8a8 8 0 0 1 0-16h8v-8a8 8 0 0 1 16 0v8h8a8 8 0 0 1 8 8",
      1,
    ],
  ],
  flame: [
    [
      "M208 144a80 80 0 0 1-77.94 80A40 40 0 0 0 168 184c0-40-40-64-40-64s-40 24-40 64a40 40 0 0 0 37.94 40A80 80 0 0 1 48 144c0-72 80-120 80-120s80 48 80 120",
      0.2,
    ],
    [
      "M173.79 51.48a221.3 221.3 0 0 0-41.67-34.34a8 8 0 0 0-8.24 0a221.3 221.3 0 0 0-41.67 34.34C54.59 80.48 40 112.47 40 144a88 88 0 0 0 176 0c0-31.53-14.59-63.52-42.21-92.52M96 184c0-27.67 22.53-47.28 32-54.3c9.48 7 32 26.63 32 54.3a32 32 0 0 1-64 0m77.27 15.93A47.8 47.8 0 0 0 176 184c0-44-42.09-69.79-43.88-70.86a8 8 0 0 0-8.24 0C122.09 114.21 80 140 80 184a47.8 47.8 0 0 0 2.73 15.93A71.88 71.88 0 0 1 56 144c0-34.41 20.4-63.15 37.52-81.19A216.2 216.2 0 0 1 128 33.54a215.8 215.8 0 0 1 34.48 29.27C193.49 95.5 200 125 200 144a71.88 71.88 0 0 1-26.73 55.93",
      1,
    ],
  ],
} as unknown as Record<string, [string, number][]>;

const Ico = ({
  d,
  size,
  style,
}: {
  d: string;
  size: number;
  style?: CSSProperties;
}) => (
  <svg
    viewBox="0 0 256 256"
    width={size}
    height={size}
    style={{ display: "block", ...style }}
    aria-hidden="true"
  >
    <path fill="currentColor" d={d} />
  </svg>
);

const Duo = ({
  p,
  size,
  color,
}: {
  p: [string, number][];
  size: number;
  color: string;
}) => (
  <svg
    viewBox="0 0 256 256"
    width={size}
    height={size}
    style={{ display: "block", flexShrink: 0, color }}
    aria-hidden="true"
  >
    {p.map(([d, o], i) => (
      <path key={i} fill="currentColor" d={d} opacity={o} />
    ))}
  </svg>
);

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

type Opts = {
  pal?: string[];
  shape?: "petal" | "clover" | "leaf" | "marigold";
  mode?: "hang" | "rise";
  moon?: boolean;
  kind?: "menorah" | "kinara";
};

type Moment = {
  title: string;
  effect: CalendarEffect;
  color: string;
  icon: [string, number][];
  opts?: Opts;
  scene?: string;
};

type Fest = Omit<Moment, "icon"> & {
  icon: string;
  on: (y: number) => [number, number][];
};

const fixed = (m: number, d: number) => () => [[m, d]] as [number, number][];
const byYear = (t: Record<number, [number, number]>) => (y: number) =>
  (t[y] ? [t[y]] : []) as [number, number][];
const nth = (m: number, wd: number, n: number) => (y: number) =>
  [[m, 1 + ((wd - new Date(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7]] as [
    number,
    number,
  ][];

const easter = (y: number) => {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
};

const fromEaster = (days: number) => (y: number) => {
  const e = easter(y);
  const t = new Date(e.getFullYear(), e.getMonth(), e.getDate() + days);
  return [[t.getMonth(), t.getDate()]] as [number, number][];
};

// Sri Lankan national flag colours (Crimson, Gold, Saffron, Emerald)
const SL_FLAG = ["#8D153A", "#FFBE29", "#EB7400", "#00534E"];
const AVURUDU_PAL = ["#ffbe29", "#ff8f00", "#e63946", "#ffffff"];
const POYA_LANTERN_PAL = ["#fff1c9", "#ffd98a", "#ffe9b0"];

/**
 * Sri Lankan Public, Bank, Mercantile, Full Moon Poya Days & Cultural Days
 * (Official Sri Lankan Poya & Public Holiday calendars for 2025–2027 + recurring national days)
 */
const FESTS: Fest[] = [
  // January
  {
    title: "New Year's Day",
    effect: "confetti",
    icon: "confetti",
    color: "#d4a017",
    on: fixed(0, 1),
  },
  {
    title: "Duruthu Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [0, 13], 2026: [0, 3], 2027: [0, 22] }),
  },
  {
    title: "Tamil Thai Pongal Day",
    effect: "petals",
    icon: "sun",
    color: "#ff9500",
    opts: { shape: "marigold", pal: ["#ffb300", "#ff8f00", "#ffd54f"] },
    scene: "marigold",
    on: byYear({ 2025: [0, 14], 2026: [0, 15], 2027: [0, 15] }),
  },

  // February
  {
    title: "Nawam Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "midautumn",
    on: byYear({ 2025: [1, 12], 2026: [1, 1], 2027: [1, 20] }),
  },
  {
    title: "Independence Day",
    effect: "fireworks",
    icon: "flag",
    color: "#8D153A",
    opts: { pal: SL_FLAG },
    scene: "fireworks",
    on: fixed(1, 4),
  },
  {
    title: "Valentine's Day",
    effect: "hearts",
    icon: "heart",
    color: "#ff2d55",
    on: fixed(1, 14),
  },
  {
    title: "Maha Sivarathri Day",
    effect: "glitter",
    icon: "pray",
    color: "#3478f6",
    opts: { pal: ["#ffffff", "#a9c8ff", "#ffe39a"] },
    scene: "deepblue",
    on: byYear({ 2025: [1, 26], 2026: [1, 15], 2027: [2, 6] }),
  },

  // March
  {
    title: "Medin Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [2, 13], 2026: [2, 2], 2027: [2, 22] }),
  },
  {
    title: "International Women's Day",
    effect: "petals",
    icon: "female",
    color: "#af52de",
    opts: { pal: ["#d9b3ff", "#b980f0", "#f3d9ff"] },
    scene: "violet",
    on: fixed(2, 8),
  },
  {
    title: "Id-Ul-Fitr (Ramazan)",
    effect: "crescent",
    icon: "moonStars",
    color: "#1fa38a",
    on: byYear({ 2025: [2, 31], 2026: [2, 21], 2027: [2, 10] }),
  },

  // April
  {
    title: "Bak Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [3, 12], 2026: [3, 1], 2027: [3, 20] }),
  },
  {
    title: "April Fools' Day",
    effect: "prank",
    icon: "wink",
    color: "#ff9f0a",
    on: fixed(3, 1),
  },
  {
    title: "Good Friday",
    effect: "candles",
    icon: "flame",
    color: "#a855f7",
    opts: { kind: "kinara" },
    scene: "plum",
    on: fromEaster(-2),
  },
  {
    title: "Easter Sunday",
    effect: "eggs",
    icon: "egg",
    color: "#ffb340",
    on: fromEaster(0),
  },
  {
    title: "Sinhala & Tamil New Year Eve",
    effect: "petals",
    icon: "flower",
    color: "#ff8f00",
    opts: { shape: "marigold", pal: ["#ffb300", "#ff7043", "#ffd54f"] },
    scene: "marigold",
    on: fixed(3, 13),
  },
  {
    title: "Sinhala & Tamil New Year Day",
    effect: "fireworks",
    icon: "sun",
    color: "#eb7400",
    opts: { pal: AVURUDU_PAL },
    scene: "fireworks",
    on: fixed(3, 14),
  },
  {
    title: "Earth Day",
    effect: "petals",
    icon: "globe",
    color: "#34c759",
    opts: { shape: "leaf", pal: ["#34c759", "#7bd389", "#1f8a4c"] },
    scene: "green",
    on: fixed(3, 22),
  },

  // May
  {
    title: "Vesak Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [4, 12], 2026: [4, 1], 2027: [4, 19] }),
  },
  {
    title: "May Day",
    effect: "confetti",
    icon: "flag",
    color: "#e53935",
    opts: { pal: ["#e53935", "#ffbe29", "#ffffff"] },
    on: fixed(4, 1),
  },
  {
    title: "Day Following Vesak Poya",
    effect: "lights",
    icon: "lotus",
    color: "#f5a623",
    on: byYear({ 2025: [4, 13], 2026: [4, 2], 2027: [4, 20] }),
  },
  {
    title: "Mother's Day",
    effect: "hearts",
    icon: "handHeart",
    color: "#ff2d55",
    on: nth(4, 0, 2),
  },
  {
    title: "Id-Ul-Alha (Hadji Festival)",
    effect: "crescent",
    icon: "moonStars",
    color: "#1fa38a",
    on: byYear({ 2025: [5, 7], 2026: [4, 28], 2027: [4, 17] }),
  },
  {
    title: "Adhi Poson Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2026: [4, 30] }),
  },
  {
    title: "State Vesak Holiday",
    effect: "lights",
    icon: "lotus",
    color: "#f5a623",
    on: byYear({ 2026: [4, 31] }),
  },

  // June
  {
    title: "Father's Day",
    effect: "balloons",
    icon: "gift",
    color: "#0a84ff",
    on: nth(5, 0, 3),
  },
  {
    title: "Poson Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "midautumn",
    on: byYear({ 2025: [5, 10], 2026: [5, 29], 2027: [5, 18] }),
  },

  // July
  {
    title: "Esala Full Moon Poya Day",
    effect: "lights",
    icon: "lotus",
    color: "#ff9f0a",
    scene: "lights",
    on: byYear({ 2025: [6, 10], 2026: [6, 29], 2027: [6, 18] }),
  },

  // August
  {
    title: "Milad-Un-Nabi",
    effect: "crescent",
    icon: "moonStars",
    color: "#1fa38a",
    on: byYear({ 2025: [8, 5], 2026: [7, 26], 2027: [7, 15] }),
  },
  {
    title: "Nikini Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [7, 8], 2026: [7, 27], 2027: [7, 16] }),
  },

  // September
  {
    title: "Binara Full Moon Poya Day",
    effect: "glitter",
    icon: "lotus",
    color: "#64a8ff",
    opts: { pal: ["#ffffff", "#a9c8ff", "#ffe39a"] },
    scene: "deepblue",
    on: byYear({ 2025: [8, 7], 2026: [8, 26], 2027: [8, 15] }),
  },

  // October
  {
    title: "World Children's Day",
    effect: "balloons",
    icon: "gift",
    color: "#0a84ff",
    on: fixed(9, 1),
  },
  {
    title: "Teachers' Day",
    effect: "glitter",
    icon: "star",
    color: "#d4a017",
    opts: { pal: ["#ffd76a", "#fff1c2", "#ffb84d"] },
    scene: "plum",
    on: fixed(9, 6),
  },
  {
    title: "Vap Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "vesak",
    on: byYear({ 2025: [9, 6], 2026: [9, 25], 2027: [9, 15] }),
  },
  {
    title: "Halloween",
    effect: "bats",
    icon: "ghost",
    color: "#ff7a1a",
    on: fixed(9, 31),
  },

  // November
  {
    title: "Deepavali Festival Day",
    effect: "lights",
    icon: "lotus",
    color: "#f5a623",
    on: byYear({ 2025: [9, 20], 2026: [10, 8], 2027: [9, 28] }),
  },
  {
    title: "Il Full Moon Poya Day",
    effect: "lights",
    icon: "lotus",
    color: "#f5b942",
    scene: "lights",
    on: byYear({ 2025: [10, 5], 2026: [10, 24], 2027: [10, 13] }),
  },

  // December
  {
    title: "Unduvap Full Moon Poya Day",
    effect: "lanterns",
    icon: "lotus",
    color: "#f5b942",
    opts: { mode: "rise", moon: true, pal: POYA_LANTERN_PAL },
    scene: "midautumn",
    on: byYear({ 2025: [11, 4], 2026: [11, 23], 2027: [11, 13] }),
  },
  {
    title: "Christmas Day",
    effect: "snow",
    icon: "tree",
    color: "#34c759",
    on: fixed(11, 25),
  },
  {
    title: "New Year's Eve",
    effect: "fireworks",
    icon: "champagne",
    color: "#bf5af2",
    on: fixed(11, 31),
  },
];

const ICON_OF: Partial<Record<CalendarEffect, string>> = {
  snow: "tree",
  fireworks: "sparkle",
  confetti: "confetti",
  hearts: "heart",
  colours: "palette",
  petals: "tulip",
  prank: "wink",
  bats: "ghost",
  lights: "lotus",
  balloons: "cake",
  lanterns: "moon",
  crescent: "moonStars",
  candles: "flame",
  kites: "sun",
  eggs: "egg",
  bonfire: "fire",
  splash: "sun",
  glitter: "sparkle",
};

const COLOR_OF: Record<CalendarEffect, string> = {
  snow: "#34c759",
  fireworks: "#bf5af2",
  confetti: "#d4a017",
  hearts: "#ff2d55",
  colours: "#ff2d95",
  petals: "#ff6b9a",
  prank: "#ff9f0a",
  bats: "#ff7a1a",
  lights: "#f5a623",
  balloons: "#0a84ff",
  lanterns: "#e8352b",
  crescent: "#1fa38a",
  candles: "#3478f6",
  kites: "#ff9500",
  eggs: "#ffb340",
  bonfire: "#ff6a00",
  splash: "#0a84ff",
  glitter: "#d4a017",
};

const SCENES: Record<string, { night: boolean; bg: string }> = {
  snow: {
    night: true,
    bg: "radial-gradient(120% 60% at 50% 115%, #5b7fbf 0%, transparent 60%), linear-gradient(180deg, #0a1633 0%, #16295a 55%, #26427c 100%)",
  },
  fireworks: {
    night: true,
    bg: "radial-gradient(130% 70% at 50% 120%, #2f2466 0%, transparent 62%), linear-gradient(180deg, #04050e 0%, #0b0f2a 60%, #151a40 100%)",
  },
  bats: {
    night: true,
    bg: "radial-gradient(60% 45% at 80% 12%, rgba(255,150,70,.45) 0%, transparent 60%), linear-gradient(180deg, #3b1d5e 0%, #4a2163 55%, #5e2550 100%)",
  },
  lights: {
    night: true,
    bg: "radial-gradient(110% 70% at 50% 125%, #8a3a10 0%, transparent 62%), linear-gradient(180deg, #160809 0%, #2a110b 60%, #3a170c 100%)",
  },
  confetti: {
    night: false,
    bg: "linear-gradient(180deg, #fffaf0 0%, #fff1cf 100%)",
  },
  hearts: {
    night: false,
    bg: "linear-gradient(180deg, #fff6f8 0%, #ffe2ea 100%)",
  },
  colours: {
    night: false,
    bg: "linear-gradient(180deg, #ffffff 0%, #fbf4ff 100%)",
  },
  petals: {
    night: false,
    bg: "linear-gradient(180deg, #fff9fb 0%, #ffeef3 100%)",
  },
  balloons: {
    night: false,
    bg: "linear-gradient(180deg, #f7fbff 0%, #e6f1ff 100%)",
  },
  crescent: {
    night: true,
    bg: "radial-gradient(60% 40% at 80% 12%, rgba(255,226,150,.18) 0%, transparent 60%), linear-gradient(180deg, #04182a 0%, #0a2f44 60%, #134f60 100%)",
  },
  vesak: {
    night: true,
    bg: "radial-gradient(100% 60% at 50% 120%, #5a3b6a 0%, transparent 62%), linear-gradient(180deg, #0d0f2c 0%, #1b1a48 60%, #2c2456 100%)",
  },
  midautumn: {
    night: true,
    bg: "radial-gradient(55% 38% at 80% 13%, rgba(255,214,140,.35) 0%, transparent 60%), linear-gradient(180deg, #091230 0%, #17204a 60%, #29275a 100%)",
  },
  candles: {
    night: true,
    bg: "radial-gradient(100% 60% at 50% 70%, rgba(255,190,90,.16) 0%, transparent 60%), linear-gradient(180deg, #060f27 0%, #0d1d45 60%, #152f69 100%)",
  },
  bonfire: {
    night: true,
    bg: "radial-gradient(100% 60% at 50% 118%, #c2510f 0%, transparent 62%), linear-gradient(180deg, #0c0605 0%, #221008 60%, #34150a 100%)",
  },
  splash: {
    night: false,
    bg: "linear-gradient(180deg, #f3fbff 0%, #d6efff 100%)",
  },
  eggs: {
    night: false,
    bg: "linear-gradient(180deg, #fbfff4 0%, #eaf6d8 100%)",
  },
  kites: {
    night: false,
    bg: "linear-gradient(180deg, #e3f2ff 0%, #fff4e0 100%)",
  },
  glitter: {
    night: true,
    bg: "linear-gradient(180deg, #120c1f 0%, #241638 60%, #33204a 100%)",
  },
  plum: {
    night: true,
    bg: "radial-gradient(90% 60% at 50% 115%, #6b3a1a 0%, transparent 62%), linear-gradient(180deg, #160c1d 0%, #2a1631 60%, #3a1d38 100%)",
  },
  deepblue: {
    night: true,
    bg: "linear-gradient(180deg, #050e27 0%, #0b1d4c 60%, #142f6c 100%)",
  },
  marigold: {
    night: false,
    bg: "linear-gradient(180deg, #fffaf0 0%, #ffecc7 100%)",
  },
  green: {
    night: false,
    bg: "linear-gradient(180deg, #f6fff4 0%, #e1f5df 100%)",
  },
  violet: {
    night: false,
    bg: "linear-gradient(180deg, #fbf7ff 0%, #eee2ff 100%)",
  },
};

export default function MagicCalendar({
  birthday = null,
  moments: extra = [],
  weekStart = 0,
  sound = true,
  volume = 0.8,
  autoplay = false,
  className = "",
}: MagicCalendarProps) {
  const reduce = !!useReducedMotion();
  const sfx = useSound(sound, volume);
  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(cardRef, { margin: "120px" });
  const inViewRef = useRef(inView);
  const touched = useRef(false);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    inViewRef.current = inView;
  }, [inView]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 330));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const today = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return { y: get("year"), m: get("month") - 1, d: get("day") };
  }, []);

  const [view, setView] = useState({ y: today.y, m: today.m });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const [dir, setDir] = useState(0);
  const [sel, setSel] = useState(today);
  const [focusDay, setFocusDay] = useState(today.d);
  const kbd = useRef(false);
  const [flip, setFlip] = useState(false);
  const cells = useRef(new Map<number, HTMLButtonElement>());

  const momentsOf = (y: number, m: number) => {
    const out = new Map<number, Moment[]>();
    const put = (d: number, mo: Moment) =>
      out.set(d, [...(out.get(d) ?? []), mo]);
    FESTS.forEach((f) =>
      f
        .on(y)
        .forEach(([mm, d]) => mm === m && put(d, { ...f, icon: D[f.icon] })),
    );
    if (birthday && birthday.month - 1 === m)
      put(birthday.day, {
        title: birthday.name ? `${birthday.name}'s birthday` : "Birthday",
        effect: "balloons",
        color: COLOR_OF.balloons,
        icon: D.cake,
      });
    extra.forEach(
      (x) =>
        x.month - 1 === m &&
        (x.year == null || x.year === y) &&
        put(x.day, {
          title: x.title,
          effect: x.effect,
          color: x.color ?? COLOR_OF[x.effect],
          icon: D[ICON_OF[x.effect] ?? "sparkle"],
        }),
    );
    return out;
  };

  const [which, setWhich] = useState(0);
  const monthMoments = useMemo(
    () => momentsOf(view.y, view.m),
    [view.y, view.m, birthday?.month, birthday?.day, birthday?.name, extra], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const selList = useMemo(
    () => momentsOf(sel.y, sel.m).get(sel.d) ?? [],
    [sel, birthday?.month, birthday?.day, birthday?.name, extra], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const selMoment = selList.length ? selList[which % selList.length] : null;
  const scene = selMoment
    ? (SCENES[selMoment.scene ?? selMoment.effect] ?? null)
    : null;

  const fxs = useRef<Fx[]>([]);
  const raf = useRef(0);
  const running = useRef(false);

  const paint = (dt: number) => {
    const cv = canvasRef.current,
      bv = backRef.current,
      card = cardRef.current;
    if (!cv || !bv || !card) return false;
    const W = card.clientWidth,
      H = card.clientHeight,
      dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [cv, bv])
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
    const g = cv.getContext("2d"),
      gb = bv.getContext("2d");
    if (!g || !gb) return false;
    for (const x of [g, gb]) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, W, H);
    }
    const list = fxs.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      if (f.dying) f.alpha -= dt * 1.8;
      const alive = dt > 0 ? f.step(dt) : true;
      if (!alive || f.alpha <= 0) list.splice(i, 1);
    }
    for (const f of list) {
      if (f.back) {
        gb.save();
        f.back(gb, Math.max(0, f.alpha));
        gb.restore();
      }
      g.save();
      f.draw(g, Math.max(0, f.alpha));
      g.restore();
    }
    return list.length > 0;
  };

  const ensureLoop = () => {
    if (running.current || reduce) return;
    running.current = true;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const more = paint(dt);
      if (more && inViewRef.current) raf.current = requestAnimationFrame(frame);
      else running.current = false;
    };
    raf.current = requestAnimationFrame(frame);
  };

  useEffect(() => {
    if (inView && fxs.current.length) ensureLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const prank = () => {
    sfx.note(300, {
      glide: 640,
      type: "triangle",
      dur: 0.32,
      gain: 0.05,
      bell: 0,
    });
    sfx.note(640, {
      at: 1.55,
      glide: 300,
      type: "triangle",
      dur: 0.32,
      gain: 0.05,
      bell: 0,
    });
    if (reduce) return;
    setFlip(true);
    window.setTimeout(() => setFlip(false), 1600);
  };

  const play = (
    mo: Pick<Moment, "effect" | "opts">,
    cell?: HTMLElement | null,
  ) => {
    fxs.current.forEach((f) => (f.dying = true));
    const effect = mo.effect;
    if (effect === "prank") {
      prank();
      ensureLoop();
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    const W = card.clientWidth,
      H = card.clientHeight;
    let ox = W / 2,
      oy = H / 2;
    if (cell) {
      const a = card.getBoundingClientRect(),
        b = cell.getBoundingClientRect();
      ox = b.left - a.left + b.width / 2;
      oy = b.top - a.top + b.height / 2;
    }
    const fx = MAKERS[effect]({
      W,
      H,
      ox,
      oy,
      sfx,
      still: reduce,
      o: mo.opts ?? {},
    });
    if (reduce) {
      for (let i = 0; i < 150; i++) fx.step(1 / 60);
      fxs.current = [fx];
      paint(0);
      return;
    }
    fxs.current.push(fx);
    ensureLoop();
  };

  const stopFx = () => {
    fxs.current.forEach((f) => (f.dying = true));
    if (reduce) {
      fxs.current = [];
      paint(0);
    } else ensureLoop();
  };

  const step = (n: number) => {
    const d = new Date(viewRef.current.y, viewRef.current.m + n, 1);
    setDir(n);
    setView({ y: d.getFullYear(), m: d.getMonth() });
    setFocusDay((f) =>
      Math.min(f, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()),
    );
  };

  const select = (y: number, m: number, d: number, celebrate = true) => {
    setSel({ y, m, d });
    setFocusDay(d);
    const mo = momentsOf(y, m).get(d)?.[0];
    setWhich(0);
    if (mo && celebrate) {
      const cell =
        viewRef.current.y === y && viewRef.current.m === m
          ? cells.current.get(d)
          : null;
      play(mo, cell);
    } else if (!mo) {
      stopFx();
      sfx.tick({ freq: 1500, gain: 0.02 });
    }
  };

  const goToday = () => {
    touched.current = true;
    unlockAudio();
    const diff = (today.y - view.y) * 12 + (today.m - view.m);
    if (diff) {
      setDir(Math.sign(diff));
      setView({ y: today.y, m: today.m });
    }
    select(today.y, today.m, today.d, false);
    if (!momentsOf(today.y, today.m).get(today.d)) stopFx();
  };

  const onDayKey = (e: RKeyboardEvent, d: number) => {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[
      e.key
    ];
    if (delta == null) {
      if (e.key === "Escape") stopFx();
      return;
    }
    e.preventDefault();
    touched.current = true;
    kbd.current = true;
    const t = new Date(view.y, view.m, d + delta);
    if (t.getMonth() !== view.m || t.getFullYear() !== view.y) {
      setDir(Math.sign(delta));
      setView({ y: t.getFullYear(), m: t.getMonth() });
    }
    setFocusDay(t.getDate());
  };

  useEffect(() => {
    if (!kbd.current) return;
    const id = window.setTimeout(
      () => cells.current.get(focusDay)?.focus(),
      30,
    );
    return () => window.clearTimeout(id);
  }, [focusDay, view]);

  useEffect(() => {
    if (!autoplay || !inView) return;
    let alive = true;
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    const y0 = today.y;
    const at = (title: string, y: number) =>
      FESTS.find((f) => f.title === title)?.on(y)[0];
    const tour: [number, number, number, number][] = [];
    (
      [
        ["Christmas Day", y0, 6500],
        ["New Year's Eve", y0, 7000],
        ["Independence Day", y0 + 1, 6000],
        ["Sinhala & Tamil New Year Day", y0 + 1, 6000],
        ["Vesak Full Moon Poya Day", y0 + 1, 5500],
        ["Id-Ul-Fitr (Ramazan)", y0 + 1, 5500],
        ["Deepavali Festival Day", y0 + 1, 6000],
      ] as [string, number, number][]
    ).forEach(([name, y, dwell]) => {
      const d = at(name, y);
      if (d) tour.push([y, d[0], d[1], dwell]);
    });
    (async () => {
      await wait(900);
      let i = 0;
      while (alive && !touched.current && tour.length > 0) {
        const [ty, tm, td, dwell] = tour[i % tour.length];
        for (;;) {
          if (!alive || touched.current) return;
          const v = viewRef.current;
          const diff = (ty - v.y) * 12 + (tm - v.m);
          if (diff === 0) break;
          step(Math.sign(diff));
          await wait(Math.abs(diff) > 2 ? 240 : 420);
        }
        await wait(550);
        if (!alive || touched.current) return;
        select(ty, tm, td);
        await wait(dwell);
        i++;
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, inView]);

  const first = (new Date(view.y, view.m, 1).getDay() - weekStart + 7) % 7;
  const dim = new Date(view.y, view.m + 1, 0).getDate();
  const weekdays = Array.from(
    { length: 7 },
    (_, i) => DAYS[(i + weekStart) % 7],
  );
  const weeks = Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => w * 7 + i - first + 1),
  );
  const isToday = (d: number) =>
    view.y === today.y && view.m === today.m && d === today.d;
  const isSel = (d: number) =>
    view.y === sel.y && view.m === sel.m && d === sel.d;

  const selDate = new Date(sel.y, sel.m, sel.d);
  const upcoming = useMemo(() => {
    for (let i = 1; i <= 400; i++) {
      const t = new Date(sel.y, sel.m, sel.d + i);
      const mo = momentsOf(t.getFullYear(), t.getMonth()).get(t.getDate())?.[0];
      if (mo) return { mo, days: i };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, birthday?.month, birthday?.day, extra]);

  // Theme-matched CSS variables (pure CSS tokens on default state for zero SSR hydration mismatch)
  const vars = (
    scene
      ? {
          "--fg": scene.night ? "#ffffff" : "#1A3636",
          "--fg2": scene.night
            ? "rgba(255,255,255,.74)"
            : "rgba(26,54,54,.72)",
          "--fg3": scene.night
            ? "rgba(255,255,255,.45)"
            : "rgba(26,54,54,.45)",
          "--line": scene.night
            ? "rgba(255,255,255,.16)"
            : "rgba(26,54,54,.12)",
          "--hover": scene.night
            ? "rgba(255,255,255,.12)"
            : "rgba(26,54,54,.06)",
          "--sel": scene.night ? "#ffffff" : "#1A3636",
          "--selfg": scene.night ? "#0f2020" : "#ffffff",
          "--today": scene.night ? "#D6BD98" : "#9a5b13",
          "--today-fg": scene.night ? "#0f2020" : "#ffffff",
          "--sel-shadow": scene.night
            ? "0 6px 18px -6px rgba(0,0,0,.6)"
            : "0 8px 16px -8px rgba(26,54,54,.45), inset 0 1px 0 rgba(255,255,255,.14)",
        }
      : {
          "--fg": "var(--cal-fg)",
          "--fg2": "var(--cal-fg2)",
          "--fg3": "var(--cal-fg3)",
          "--line": "var(--cal-line)",
          "--hover": "var(--cal-hover)",
          "--sel": "var(--primary)",
          "--selfg": "var(--primary-foreground)",
          "--today": "var(--cal-today)",
          "--today-fg": "var(--cal-today-fg)",
          "--sel-shadow": "var(--cal-sel-shadow)",
        }
  ) as CSSProperties;

  const ease = {
    transition:
      "color .6s, background-color .6s, border-color .6s, opacity .6s",
  };

  const slide = {
    initial: (d: number) =>
      reduce ? { opacity: 0 } : { opacity: 0, x: d * 28 },
    animate: { opacity: 1, x: 0 },
    exit: (d: number) =>
      reduce ? { opacity: 0 } : { opacity: 0, x: -d * 28, filter: "blur(4px)" },
  };

  const notToday =
    view.y !== today.y ||
    view.m !== today.m ||
    sel.d !== today.d ||
    sel.m !== today.m ||
    sel.y !== today.y;

  return (
    <div
      ref={cardRef}
      onPointerDown={() => {
        touched.current = true;
        kbd.current = false;
        unlockAudio();
      }}
      className={`glass-panel relative w-full select-none overflow-hidden rounded-3xl border-muted/25 shadow-lg transition-shadow ${className}`}
      style={{ ...vars, fontFeatureSettings: '"tnum" 1, "ss01" 1' }}
    >
      <AnimatePresence>
        {scene && (
          <motion.div
            key={selMoment?.effect}
            aria-hidden="true"
            className="absolute inset-0"
            style={{ background: scene.bg }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: reduce ? 0.2 : 0.9,
              ease: [0.4, 0, 0.2, 1],
            }}
          />
        )}
      </AnimatePresence>
      <canvas
        ref={backRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      <motion.div
        className="relative px-6 pb-6 pt-6"
        animate={{ rotate: flip ? 180 : 0 }}
        transition={
          flip
            ? { type: "spring", stiffness: 140, damping: 11 }
            : { type: "spring", stiffness: 170, damping: 13 }
        }
      >
        {/* Header: Month & Year + Controls */}
        <div className="flex items-end justify-between gap-3">
          <div className="relative h-10 min-w-0 flex-1 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.h3
                key={`${view.y}-${view.m}`}
                custom={dir}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: dir * 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -dir * 18 }}
                transition={{ type: "spring", stiffness: 360, damping: 34 }}
                className="absolute inset-0 truncate text-[24px] leading-10 tracking-[-0.03em] min-[400px]:text-[28px]"
                aria-live="polite"
              >
                <span
                  className="font-bold"
                  style={{ color: "var(--fg)", ...ease }}
                >
                  {MONTHS[view.m]}
                </span>{" "}
                {!narrow && (
                  <span
                    className="font-light"
                    style={{ color: "var(--fg3)", ...ease }}
                  >
                    {view.y}
                  </span>
                )}
              </motion.h3>
            </AnimatePresence>
          </div>
          <div className="-mr-2 flex shrink-0 items-center pb-1">
            <AnimatePresence initial={false}>
              {notToday && (
                <motion.button
                  key="today"
                  type="button"
                  onClick={goToday}
                  initial={{ opacity: 0, x: 6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 6 }}
                  className="rounded-full px-2 py-1 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ color: "var(--today)", ...ease }}
                >
                  Today
                </motion.button>
              )}
            </AnimatePresence>
            {([-1, 1] as const).map((n) => (
              <button
                key={n}
                type="button"
                aria-label={n < 0 ? "Previous month" : "Next month"}
                onClick={() => {
                  touched.current = true;
                  sfx.tick({ freq: 1300, gain: 0.015 });
                  step(n);
                }}
                className="grid h-8 w-8 place-items-center rounded-full outline-none transition-[transform,background-color] duration-200 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring hover:[background:var(--hover)]"
                style={{ color: "var(--fg)" }}
              >
                <Ico d={n < 0 ? I.prev : I.next} size={18} />
              </button>
            ))}
          </div>
        </div>

        {/* Weekdays */}
        <div
          className="mt-4 grid grid-cols-7 text-center text-[11px] font-semibold tracking-[0.04em]"
          aria-hidden="true"
          style={{ color: "var(--fg3)", ...ease }}
        >
          {weekdays.map((d, i) => (
            <span key={i}>{d.slice(0, 1)}</span>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="relative mt-1.5">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={`${view.y}-${view.m}`}
              custom={dir}
              variants={slide}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ type: "spring", stiffness: 300, damping: 34 }}
              role="grid"
              aria-label={`${MONTHS[view.m]} ${view.y}`}
            >
              {weeks.map((week, w) => (
                <div key={w} role="row" className="grid grid-cols-7">
                  {week.map((d, i) => {
                    if (d < 1 || d > dim)
                      return (
                        <div key={i} role="gridcell" className="h-[44px]" />
                      );
                    const list = monthMoments.get(d) ?? [];
                    const mo = list[0];
                    const s = isSel(d),
                      t = isToday(d);
                    const wd = new Date(view.y, view.m, d).getDay();
                    const weekend = wd === 0 || wd === 6;
                    return (
                      <div
                        key={i}
                        role="gridcell"
                        aria-selected={s}
                        className="grid h-[44px] place-items-center"
                      >
                        <motion.button
                          ref={(el) => {
                            if (el) cells.current.set(d, el);
                            else cells.current.delete(d);
                          }}
                          type="button"
                          tabIndex={d === focusDay ? 0 : -1}
                          aria-label={`${DAYS[wd]} ${d} ${MONTHS[view.m]} ${view.y}${t ? ", today" : ""}${list.length ? `, ${list.map((x) => x.title).join(" and ")}` : ""}`}
                          aria-current={t ? "date" : undefined}
                          onClick={() => {
                            touched.current = true;
                            unlockAudio();
                            select(view.y, view.m, d);
                          }}
                          onFocus={() => setFocusDay(d)}
                          onKeyDown={(e) => onDayKey(e, d)}
                          initial={
                            dir === 0 || reduce ? false : { opacity: 0, y: 5 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            delay: dir === 0 ? 0 : (w + i) * 0.014,
                            type: "spring",
                            stiffness: 420,
                            damping: 30,
                          }}
                          whileTap={reduce ? undefined : { scale: 0.9 }}
                          className="group relative grid h-[38px] w-[38px] place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                            style={{ background: "var(--hover)" }}
                          />
                          {s && (
                            <motion.span
                              layoutId="mc-sel"
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full"
                              style={{
                                background: t ? "var(--today)" : "var(--sel)",
                                boxShadow: "var(--sel-shadow)",
                                transition: "background-color .6s",
                              }}
                              transition={
                                reduce
                                  ? { duration: 0 }
                                  : {
                                      type: "spring",
                                      stiffness: 520,
                                      damping: 38,
                                    }
                              }
                            />
                          )}
                          <span
                            className={`relative text-[16px] leading-none ${t || s ? "font-semibold" : "font-medium"}`}
                            style={{
                              color: s
                                ? t
                                  ? "var(--today-fg)"
                                  : "var(--selfg)"
                                : t
                                  ? "var(--today)"
                                  : weekend
                                    ? "var(--fg2)"
                                    : "var(--fg)",
                              ...ease,
                            }}
                          >
                            {d}
                          </span>
                          {mo && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-[4px] left-1/2 flex -translate-x-1/2 gap-[3px] transition-transform duration-300 group-hover:scale-125"
                            >
                              {list.slice(0, 3).map((x, k) => (
                                <span
                                  key={k}
                                  className="h-[4px] w-[4px] rounded-full"
                                  style={{
                                    background: s
                                      ? scene
                                        ? scene.night
                                          ? x.color
                                          : "#fff"
                                        : "var(--selfg)"
                                      : x.color,
                                  }}
                                />
                              ))}
                            </span>
                          )}
                        </motion.button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Selected Day Footer */}
        <div
          className="mt-4 border-t pt-4"
          style={{ borderColor: "var(--line)", ...ease }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${sel.y}-${sel.m}-${sel.d}`}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className={`flex h-[58px] items-center ${narrow ? "gap-3" : "gap-4"}`}
            >
              <span
                className={`shrink-0 font-mono font-light leading-none tracking-[-0.05em] ${narrow ? "w-[40px] text-[34px]" : "w-[52px] text-[44px]"}`}
                style={{
                  color: selMoment ? selMoment.color : "var(--fg)",
                  ...ease,
                }}
              >
                {sel.d}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className={`truncate font-medium ${narrow ? "text-[12px]" : "text-[13px]"}`}
                  style={{ color: "var(--fg2)", ...ease }}
                >
                  {narrow
                    ? DAYS[selDate.getDay()].slice(0, 3)
                    : DAYS[selDate.getDay()]}
                  , {narrow ? MONTHS[sel.m].slice(0, 3) : MONTHS[sel.m]} {sel.y}
                </div>
                {selMoment ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <Duo p={selMoment.icon} size={19} color={selMoment.color} />
                    <span
                      className={`truncate font-semibold tracking-[-0.015em] ${narrow ? "text-[14px]" : "text-[16px]"}`}
                      style={{ color: "var(--fg)", ...ease }}
                    >
                      {selMoment.title}
                    </span>
                    {selList.length > 1 && (
                      <span
                        className="shrink-0 text-[13px] font-medium"
                        style={{ color: "var(--fg3)", ...ease }}
                      >
                        +{selList.length - 1}
                      </span>
                    )}
                  </div>
                ) : (
                  <div
                    className={`mt-1 truncate font-semibold tracking-[-0.015em] ${narrow ? "text-[14px]" : "text-[16px]"}`}
                    style={{ color: "var(--fg)", ...ease }}
                  >
                    {upcoming ? (
                      <>
                        {upcoming.mo.title}{" "}
                        <span
                          className="font-normal"
                          style={{ color: "var(--fg3)", ...ease }}
                        >
                          {upcoming.days === 1
                            ? "tomorrow"
                            : `in ${upcoming.days} days`}
                        </span>
                      </>
                    ) : (
                      "No upcoming holiday"
                    )}
                  </div>
                )}
              </div>
              {selMoment && (
                <button
                  type="button"
                  aria-label={
                    selList.length > 1
                      ? `Celebrate ${selList[(which + 1) % selList.length].title}`
                      : `Celebrate ${selMoment.title} again`
                  }
                  onClick={() => {
                    touched.current = true;
                    unlockAudio();
                    const nx =
                      selList.length > 1 ? (which + 1) % selList.length : which;
                    setWhich(nx);
                    play(
                      selList[nx],
                      viewRef.current.y === sel.y && viewRef.current.m === sel.m
                        ? cells.current.get(sel.d)
                        : null,
                    );
                  }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full outline-none transition-[transform,background-color] duration-200 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring hover:[background:var(--hover)]"
                  style={{
                    color: "var(--fg2)",
                    boxShadow: "inset 0 0 0 1px var(--line)",
                  }}
                >
                  <Ico d={I.again} size={16} />
                </button>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <div className="sr-only" aria-live="polite">
        {selMoment ? `${selMoment.title}` : ""}
      </div>
    </div>
  );
}

// ───────────── helpers ─────────────
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const rgbOf = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (hex: string, a: number) => {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${a})`;
};
const lift = (hex: string, k: number) => {
  const [r, g, b] = rgbOf(hex);
  const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};

const sprites = new Map<string, HTMLCanvasElement>();
const glow = (color: string) => {
  let s = sprites.get(color);
  if (s) return s;
  s = document.createElement("canvas");
  s.width = s.height = 64;
  const g = s.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, rgba(color, 1));
  gr.addColorStop(0.2, rgba(color, 0.6));
  gr.addColorStop(0.5, rgba(color, 0.16));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  sprites.set(color, s);
  return s;
};
const blit = (
  g: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  r: number,
) => g.drawImage(glow(color), x - r, y - r, r * 2, r * 2);

type Ctx = {
  W: number;
  H: number;
  ox: number;
  oy: number;
  sfx: Sound;
  still?: boolean;
  o?: Opts;
};
type Fx = {
  dying: boolean;
  alpha: number;
  step: (dt: number) => boolean;
  draw: (g: CanvasRenderingContext2D, A: number) => void;
  back?: (g: CanvasRenderingContext2D, A: number) => void;
};
const fxOf = (step: Fx["step"], draw: Fx["draw"], back?: Fx["back"]): Fx => ({
  dying: false,
  alpha: 1,
  step,
  draw,
  back,
});

// ───────────── Christmas: snow, settling in a drift ─────────────
function snowFx({ W, H, sfx }: Ctx): Fx {
  type F = {
    x: number;
    y: number;
    z: number;
    r: number;
    vy: number;
    ph: number;
    fr: number;
    rot: number;
    vr: number;
    crystal: boolean;
  };
  const flakes: F[] = [];
  const B = 3,
    n = Math.ceil(W / B) + 2,
    drift = new Float32Array(n);
  let t = 0,
    acc = 0;
  const add = () => {
    const z = 0.25 + Math.pow(Math.random(), 1.5) * 0.75;
    flakes.push({
      x: rand(-30, W + 10),
      y: rand(-30, -4),
      z,
      r: 0.7 + z * 2.3,
      vy: 34 + z * 62,
      ph: rand(0, 6.28),
      fr: rand(0.5, 1.3),
      rot: rand(0, 6.28),
      vr: rand(-0.8, 0.8),
      crystal: z > 0.88 && Math.random() < 0.4,
    });
  };
  [1568, 1319, 1175, 1047, 1319, 1568, 2093].forEach((f, i) =>
    sfx.note(f, { at: i * 0.17, dur: 1.2, gain: 0.026, bell: 0.85 }),
  );
  const crystal = (
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    rot: number,
    a: number,
  ) => {
    g.globalAlpha = a * 0.5;
    blit(g, "#cfe3ff", x, y, s * 1.8);
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = a;
    g.strokeStyle = "#ffffff";
    g.lineWidth = Math.max(0.8, s * 0.15);
    g.lineCap = "round";
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const an = (k * Math.PI) / 3,
        cx = Math.cos(an),
        sy = Math.sin(an);
      g.moveTo(0, 0);
      g.lineTo(cx * s, sy * s);
      const bx = cx * s * 0.55,
        by = sy * s * 0.55,
        l = s * 0.34;
      for (const sg of [-1, 1]) {
        const a2 = an + sg * 0.85;
        g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(a2) * l, by + Math.sin(a2) * l);
      }
    }
    g.stroke();
    g.restore();
  };
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 6 ? 80 : 26) * dt;
      while (acc > 1 && flakes.length < 340) {
        acc--;
        add();
      }
      const wind = 9 + Math.sin(t * 0.35) * 9;
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.y += f.vy * dt;
        f.x += (wind * f.z + Math.sin(t * f.fr + f.ph) * 16 * f.z) * dt;
        f.rot += f.vr * dt;
        const bi = Math.max(0, Math.min(n - 1, Math.round(f.x / B)));
        if (f.y >= H - drift[bi] - f.r * 0.4) {
          if (f.x > 0 && f.x < W)
            for (let k = -3; k <= 3; k++) {
              const j = bi + k;
              if (j >= 0 && j < n)
                drift[j] = Math.min(
                  20,
                  drift[j] + f.r * 0.32 * (1 - Math.abs(k) * 0.22),
                );
            }
          flakes.splice(i, 1);
        } else if (f.x > W + 30) f.x = -20;
      }
      for (let i = 1; i < n - 1; i++)
        drift[i] +=
          (drift[i - 1] + drift[i + 1] - 2 * drift[i]) * Math.min(0.45, dt * 6);
      return true;
    },
    (g, A) => {
      g.beginPath();
      g.moveTo(-2, H + 2);
      for (let i = 0; i < n; i++) g.lineTo(i * B, H - drift[i]);
      g.lineTo(W + 2, H + 2);
      g.closePath();
      const gr = g.createLinearGradient(0, H - 22, 0, H);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, "#c6d8f5");
      g.fillStyle = gr;
      g.globalAlpha = A * 0.96;
      g.fill();
      for (const f of flakes) {
        const a = A * (0.4 + 0.6 * f.z);
        if (f.crystal) crystal(g, f.x, f.y, 2.6 + f.z * 4.4, f.rot, a);
        else {
          g.globalAlpha = a;
          blit(g, "#ffffff", f.x, f.y, f.r * 2.6);
        }
      }
    },
  );
}

// ───────────── Independence Day, Avurudu & NYE: fireworks ─────────────
function fireworksFx({ W, H, ox, sfx, still, o }: Ctx): Fx {
  const G = 230;
  type R = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    hx: number;
    hy: number;
    pal: string[];
    type: number;
  };
  type P = {
    x: number;
    y: number;
    hx: number;
    hy: number;
    vx: number;
    vy: number;
    life: number;
    max: number;
    col: string;
    w: number;
    drag: number;
    k: number;
    crackle: boolean;
    tw: number;
  };
  const rockets: R[] = [],
    parts: P[] = [],
    flashes: { x: number; y: number; col: string; a: number }[] = [];
  const PAL = o?.pal
    ? o.pal.map((c, i, a) => [c, a[(i + 1) % a.length]])
    : [
        ["#ff4d6d", "#ffd166"],
        ["#64d2ff", "#ffffff"],
        ["#c77dff", "#ff8fd8"],
        ["#5cff9d", "#e6ff8a"],
        ["#ffd60a", "#ff9f0a"],
        ["#ffffff", "#9ad8ff"],
      ];
  let t = 0,
    next = 0.1,
    n = 0;
  const launch = () => {
    const x = n === 0 ? ox : rand(W * 0.14, W * 0.86);
    const ty = rand(H * 0.1, H * 0.4),
      y0 = H + 6;
    rockets.push({
      x,
      y: y0,
      vx: rand(-18, 18),
      vy: -Math.sqrt(2 * G * (y0 - ty)),
      hx: x,
      hy: y0,
      pal: pick(PAL),
      type: n === 0 ? 0 : Math.floor(Math.random() * 4),
    });
    n++;
    sfx.whoosh(260, 1100, { dur: 0.8, gain: 0.018 });
  };
  const burst = (r: R) => {
    const { x, y, type } = r;
    const count = type === 2 ? 90 : type === 1 ? 54 : 110;
    const sp = type === 2 ? 140 : rand(150, 215);
    for (let i = 0; i < count; i++) {
      let vx: number, vy: number;
      if (type === 1) {
        const a = (i / count) * Math.PI * 2 + rand(-0.04, 0.04),
          k = rand(0.92, 1.04);
        vx = Math.cos(a) * sp * k;
        vy = Math.sin(a) * sp * 0.5 * k;
      } else {
        const u = rand(-1, 1),
          th = rand(0, Math.PI * 2),
          s = Math.sqrt(1 - u * u),
          k = rand(0.9, 1);
        vx = s * Math.cos(th) * sp * k;
        vy = s * Math.sin(th) * sp * k;
      }
      const willow = type === 2;
      parts.push({
        x,
        y,
        hx: x,
        hy: y,
        vx,
        vy,
        life: 0,
        max: willow ? rand(2.2, 3) : rand(1.3, 1.9),
        col: willow
          ? pick(["#ffd27a", "#ffb347", "#ffe7a8"])
          : Math.random() < 0.72
            ? r.pal[0]
            : r.pal[1],
        w: willow ? 1.3 : 1.8,
        drag: willow ? 2.3 : 1.25,
        k: willow ? 3.2 : 11,
        crackle: type === 3 && Math.random() < 0.55,
        tw: rand(0, 6),
      });
    }
    flashes.push({ x, y, col: r.pal[0], a: 1 });
    sfx.note(62, { dur: 1.1, gain: 0.16, bell: 0, glide: 34 });
    sfx.whoosh(3600, 600, { dur: 0.6, gain: 0.03 });
    if (type === 3)
      for (let i = 0; i < 12; i++)
        sfx.tick({
          at: 0.85 + Math.random() * 0.7,
          freq: rand(2600, 5200),
          gain: 0.012,
        });
  };
  return fxOf(
    (dt) => {
      t += dt;
      next -= dt;
      if (next <= 0) {
        launch();
        next = t < 6 ? rand(0.45, 0.85) : rand(1.6, 3);
      }
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy += G * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.hx += (r.x - r.hx) * Math.min(1, dt * 9);
        r.hy += (r.y - r.hy) * Math.min(1, dt * 9);
        if (r.vy > -28) {
          burst(r);
          rockets.splice(i, 1);
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy = p.vy * d + 72 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.hx += (p.x - p.hx) * Math.min(1, dt * p.k);
        p.hy += (p.y - p.hy) * Math.min(1, dt * p.k);
        if (p.crackle && p.life > p.max * 0.55) {
          p.crackle = false;
          for (let k = 0; k < 3; k++)
            parts.push({
              x: p.x,
              y: p.y,
              hx: p.x,
              hy: p.y,
              vx: rand(-60, 60),
              vy: rand(-60, 60),
              life: 0,
              max: rand(0.25, 0.45),
              col: "#fff6dc",
              w: 1,
              drag: 3,
              k: 20,
              crackle: false,
              tw: rand(0, 6),
            });
        }
        if (p.life > p.max) parts.splice(i, 1);
      }
      for (let i = flashes.length - 1; i >= 0; i--)
        if ((flashes[i].a -= dt * 2.4) <= 0) flashes.splice(i, 1);
      return true;
    },
    (g, A) => {
      g.globalCompositeOperation = "lighter";
      if (!still)
        for (const f of flashes) {
          g.globalAlpha = A * f.a * 0.4;
          blit(g, f.col, f.x, f.y, 190);
        }
      g.lineCap = "round";
      if (!still)
        for (const r of rockets) {
          g.globalAlpha = A * 0.9;
          g.strokeStyle = "#ffd9a0";
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(r.hx, r.hy + 10);
          g.lineTo(r.x, r.y);
          g.stroke();
          blit(g, "#ffe2b0", r.x, r.y, 6);
        }
      for (const p of parts) {
        const k = 1 - p.life / p.max;
        let a = k * k * 1.4;
        if (p.max < 0.5) a *= 0.55 + 0.45 * Math.sin(p.life * 60 + p.tw);
        g.globalAlpha = Math.min(1, A * a);
        g.strokeStyle = p.col;
        g.lineWidth = p.w * (0.55 + 0.45 * k);
        g.beginPath();
        g.moveTo(p.hx, p.hy);
        g.lineTo(p.x, p.y);
        g.stroke();
        blit(g, p.col, p.x, p.y, 3.2 * (0.5 + k * 0.5));
      }
    },
  );
}

// ───────────── Confetti ─────────────
function confettiFx(
  { W, H, ox, oy, sfx, o }: Ctx,
  count = 160,
  rain = 60,
  quiet = false,
): Fx {
  type C = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    rot: number;
    vr: number;
    fl: number;
    vf: number;
    w: number;
    h: number;
    col: string;
    back: string;
    shape: number;
    delay: number;
  };
  const COLS = o?.pal ?? [
    "#f5c542",
    "#ffd60a",
    "#e8a400",
    "#ff375f",
    "#0a84ff",
    "#30d158",
    "#bf5af2",
    "#ff9f0a",
    "#ffe08a",
  ];
  const ps: C[] = [];
  const mk = (x: number, y: number, vx: number, vy: number, delay: number) => {
    const col = pick(COLS),
      shape = Math.random() < 0.65 ? 0 : Math.random() < 0.5 ? 1 : 2;
    ps.push({
      x,
      y,
      vx,
      vy,
      rot: rand(0, 6.28),
      vr: rand(-8, 8),
      fl: rand(0, 6.28),
      vf: rand(6, 14),
      w: shape === 2 ? 3 : rand(5, 8),
      h: shape === 2 ? rand(12, 17) : rand(8, 12),
      col,
      back: lift(col, -0.3),
      shape,
      delay,
    });
  };
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + rand(-0.95, 0.95),
      sp = rand(360, 820);
    mk(ox, oy, Math.cos(a) * sp, Math.sin(a) * sp, 0);
  }
  for (let i = 0; i < rain; i++)
    mk(
      rand(0, W),
      rand(-60, -10),
      rand(-20, 20),
      rand(30, 110),
      0.35 + Math.random() * 1.2,
    );
  if (!quiet) {
    sfx.note(170, { glide: 70, dur: 0.14, gain: 0.12, bell: 0 });
    sfx.whoosh(2600, 500, { dur: 0.35, gain: 0.04 });
    [784, 988, 1175, 1568].forEach((f, i) =>
      sfx.note(f, { at: 0.12 + i * 0.08, dur: 0.55, gain: 0.03, bell: 0.6 }),
    );
  }
  let t = 0;
  return fxOf(
    (dt) => {
      t += dt;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        if (t < p.delay) continue;
        const d = Math.exp(-3 * dt);
        p.vx *= d;
        p.vy = p.vy * d + 430 * dt;
        p.fl += p.vf * dt;
        p.rot += p.vr * dt;
        p.x += p.vx * dt + Math.sin(p.fl * 0.5) * 26 * dt;
        p.y += p.vy * dt;
        if (p.y > H + 30) ps.splice(i, 1);
      }
      return ps.length > 0;
    },
    (g, A) => {
      g.globalAlpha = A;
      for (const p of ps) {
        if (t < p.delay) continue;
        const c = Math.cos(p.fl);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.scale(1, Math.max(0.08, Math.abs(c)));
        g.fillStyle = c > 0 ? p.col : p.back;
        if (p.shape === 1) {
          g.beginPath();
          g.arc(0, 0, 3.6, 0, Math.PI * 2);
          g.fill();
        } else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
      }
    },
  );
}

// ───────────── Hearts ─────────────
function heartsFx({ W, H, ox, oy, sfx, o }: Ctx): Fx {
  type Ht = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    s: number;
    ph: number;
    age: number;
    col: string;
    float: boolean;
  };
  const hs: Ht[] = [];
  const COLS = o?.pal ?? [
    "#ff375f",
    "#ff5c7f",
    "#ff8aa5",
    "#e8174a",
    "#ffb3c4",
  ];
  for (let i = 0; i < 18; i++) {
    const a = rand(0, Math.PI * 2),
      sp = rand(110, 260);
    hs.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      s: rand(6, 12),
      ph: rand(0, 6),
      age: 0,
      col: pick(COLS),
      float: false,
    });
  }
  let t = 0,
    acc = 0;
  const rings = [0, 0.18];
  [659, 880, 1047, 1319].forEach((f, i) =>
    sfx.note(f, { at: i * 0.13, dur: 0.8, gain: 0.032, bell: 0.4 }),
  );
  const heart = (g: CanvasRenderingContext2D, s: number) => {
    g.beginPath();
    g.moveTo(0, s * 0.9);
    g.bezierCurveTo(-s * 1.25, s * 0.05, -s * 0.85, -s * 1.0, 0, -s * 0.35);
    g.bezierCurveTo(s * 0.85, -s * 1.0, s * 1.25, s * 0.05, 0, s * 0.9);
    g.closePath();
  };
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 4 ? 9 : t < 30 ? 0.8 : 0) * dt;
      while (acc > 1) {
        acc--;
        hs.push({
          x: rand(16, W - 16),
          y: H + 20,
          vx: 0,
          vy: rand(-55, -95),
          s: rand(6, 13),
          ph: rand(0, 6),
          age: 0,
          col: pick(COLS),
          float: true,
        });
      }
      for (let i = hs.length - 1; i >= 0; i--) {
        const h = hs[i];
        h.age += dt;
        const d = Math.exp(-2.4 * dt);
        h.vx *= d;
        h.vy = h.float ? h.vy : h.vy * d - 40 * dt;
        h.x += (h.vx + Math.sin(h.age * 2.2 + h.ph) * 18) * dt;
        h.y += h.vy * dt;
        if (h.y < -30 || h.age > 9) hs.splice(i, 1);
      }
      return t < 30 || hs.length > 0;
    },
    (g, A) => {
      rings.forEach((d) => {
        const k = (t - d) / 0.9;
        if (k <= 0 || k >= 1) return;
        g.globalAlpha = A * (1 - k) * 0.6;
        g.strokeStyle = "#ff375f";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(ox, oy, 18 + k * 80, 0, Math.PI * 2);
        g.stroke();
      });
      for (const h of hs) {
        const pop = Math.min(1, h.age / 0.3);
        const sc =
          h.s *
          (0.4 + 0.6 * (1 - Math.pow(1 - pop, 3))) *
          (1 + 0.06 * Math.sin(h.age * 6 + h.ph));
        const fade = Math.min(1, (h.y + 20) / 60, (9 - h.age) / 1.5);
        g.globalAlpha = A * Math.max(0, fade);
        g.save();
        g.translate(h.x, h.y);
        g.rotate(Math.sin(h.age * 2 + h.ph) * 0.18);
        heart(g, sc);
        g.fillStyle = h.col;
        g.fill();
        g.globalAlpha *= 0.5;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.ellipse(
          -sc * 0.42,
          -sc * 0.42,
          sc * 0.2,
          sc * 0.12,
          -0.6,
          0,
          Math.PI * 2,
        );
        g.fill();
        g.restore();
      }
    },
  );
}

// ───────────── Halloween: bats ─────────────
function batsFx({ W, H, ox, oy, sfx }: Ctx): Fx {
  type Bt = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ph: number;
    fs: number;
    s: number;
    age: number;
    delay: number;
  };
  const bats: Bt[] = [];
  for (let i = 0; i < 18; i++) {
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.05),
      sp = rand(110, 220);
    bats.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      ph: rand(0, 6),
      fs: rand(10, 15),
      s: rand(1.3, 2.4),
      age: 0,
      delay: i * 0.07,
    });
  }
  const fog = Array.from({ length: 7 }, (_, i) => ({
    x: (i / 6) * W,
    y: H - rand(0, 40),
    r: rand(70, 120),
    v: rand(6, 14) * (i % 2 ? 1 : -1),
  }));
  let t = 0,
    next = 4;
  sfx.note(110, { dur: 1.9, gain: 0.05, bell: 0, type: "triangle", glide: 96 });
  for (let i = 0; i < 6; i++)
    sfx.whoosh(900, 320, { at: 0.08 + i * 0.12, dur: 0.22, gain: 0.018 });
  const bat = (g: CanvasRenderingContext2D, b: Bt) => {
    const f = Math.sin(b.ph),
      wy = -f * 3.2;
    g.save();
    g.translate(b.x, b.y);
    g.scale(b.s * (b.vx < 0 ? -1 : 1), b.s);
    g.beginPath();
    for (const sg of [1, -1]) {
      g.moveTo(sg * 0.6, -0.6);
      g.quadraticCurveTo(sg * 3, -1.8 + wy * 0.5, sg * 6.2, -0.8 + wy);
      g.quadraticCurveTo(sg * 5.4, 0.5 + wy * 0.4, sg * 4.6, 1.3 + wy * 0.2);
      g.quadraticCurveTo(sg * 3.8, 0.4 + wy * 0.1, sg * 2.9, 1.5);
      g.quadraticCurveTo(sg * 2, 0.6, sg * 0.6, 1.3);
      g.closePath();
    }
    g.moveTo(1.1, 0);
    g.ellipse(0, 0.2, 1.1, 1.8, 0, 0, Math.PI * 2);
    g.moveTo(-0.9, -1.2);
    g.lineTo(-0.6, -2.6);
    g.lineTo(-0.1, -1.5);
    g.lineTo(0.1, -1.5);
    g.lineTo(0.6, -2.6);
    g.lineTo(0.9, -1.2);
    g.fillStyle = "#0b0612";
    g.fill();
    g.restore();
  };
  return fxOf(
    (dt) => {
      t += dt;
      next -= dt;
      if (next <= 0) {
        next = rand(3, 5);
        const left = Math.random() < 0.5;
        bats.push({
          x: left ? -20 : W + 20,
          y: rand(H * 0.1, H * 0.5),
          vx: (left ? 1 : -1) * rand(90, 140),
          vy: rand(-15, 15),
          ph: 0,
          fs: rand(10, 14),
          s: rand(1.2, 1.9),
          age: 0,
          delay: 0,
        });
        sfx.whoosh(800, 320, { dur: 0.25, gain: 0.012 });
      }
      for (let i = bats.length - 1; i >= 0; i--) {
        const b = bats[i];
        if (t < b.delay) continue;
        b.age += dt;
        b.ph += b.fs * dt;
        b.vy += Math.sin(b.age * 4 + b.fs) * 60 * dt;
        b.vx *= 1 + dt * 0.25;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > H + 60)
          bats.splice(i, 1);
      }
      for (const f of fog) {
        f.x += f.v * dt;
        if (f.x < -f.r) f.x = W + f.r;
        if (f.x > W + f.r) f.x = -f.r;
      }
      return true;
    },
    (g, A) => {
      g.globalAlpha = A;
      for (const b of bats) if (t >= b.delay) bat(g, b);
    },
    (g, A) => {
      const mx = W * 0.8,
        my = H * 0.13 + 18 * (1 - Math.min(1, t / 1.6)),
        mr = 26,
        rise = Math.min(1, t / 1.2);
      g.globalAlpha = A * rise * 0.45;
      blit(g, "#ff8a3d", mx, my, mr * 5);
      g.globalAlpha = A * rise * 0.85;
      const mg = g.createRadialGradient(mx - 8, my - 8, 2, mx, my, mr);
      mg.addColorStop(0, "#f7a65c");
      mg.addColorStop(1, "#c8642c");
      g.fillStyle = mg;
      g.beginPath();
      g.arc(mx, my, mr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(120,50,20,.22)";
      [
        [-7, -4, 5],
        [8, 6, 4],
        [2, -10, 3],
        [-4, 10, 3],
      ].forEach(([dx, dy, r]) => {
        g.beginPath();
        g.arc(mx + dx, my + dy, r, 0, Math.PI * 2);
        g.fill();
      });
      for (const f of fog) {
        g.globalAlpha = A * 0.16 * Math.min(1, t / 1.5);
        blit(g, "#d9c6ff", f.x, f.y, f.r);
      }
    },
  );
}

// ───────────── Deepavali, Vesak & Esala: lights, sparkler & rising lamps ─────────────
function lightsFx({ W, H, ox, oy, sfx }: Ctx): Fx {
  const BULB = ["#ffd36e", "#ff9f0a", "#ff6b5a", "#fff1c9", "#ffb347"];
  type Bl = {
    x: number;
    y: number;
    col: string;
    on: number;
    ph: number;
    rate: number;
  };
  const bulbs: Bl[] = [];
  const swags = [
    [0, W / 2, 26],
    [W / 2, W, 26],
  ];
  const wires: [number, number, number][] = [];
  swags.forEach(([a, b, sag]) => {
    wires.push([a, b, sag]);
    const len = b - a,
      count = Math.round(len / 17);
    for (let i = 1; i < count; i++) {
      const u = i / count,
        x = a + u * len,
        y = -2 + sag * 4 * u * (1 - u);
      bulbs.push({
        x,
        y: y + 4,
        col: BULB[i % BULB.length],
        on: x / W,
        ph: rand(0, 6),
        rate: rand(1.5, 3.2),
      });
    }
  });
  type Sp = {
    x: number;
    y: number;
    hx: number;
    hy: number;
    vx: number;
    vy: number;
    life: number;
    max: number;
    col: string;
  };
  const sparks: Sp[] = [];
  type Ln = {
    x: number;
    y: number;
    vy: number;
    ph: number;
    s: number;
    age: number;
  };
  const lanterns: Ln[] = [];
  let t = 0,
    acc = 0,
    lacc = 0;
  [523, 587, 659, 784, 880, 1047, 1175, 1319].forEach((f, i) =>
    sfx.note(f, { at: i * 0.12, dur: 0.9, gain: 0.022, bell: 0.9 }),
  );
  for (let i = 0; i < 26; i++)
    sfx.tick({
      at: 0.2 + i * 0.11 + Math.random() * 0.05,
      freq: rand(3200, 6200),
      gain: 0.008,
    });
  return fxOf(
    (dt) => {
      t += dt;
      if (t < 3.2) {
        acc += 170 * dt;
        while (acc > 1) {
          acc--;
          const a = rand(0, Math.PI * 2),
            sp = rand(50, 230);
          sparks.push({
            x: ox,
            y: oy,
            hx: ox,
            hy: oy,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 40,
            life: 0,
            max: rand(0.3, 0.7),
            col: Math.random() < 0.6 ? "#ffd27a" : "#fff4d6",
          });
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        const d = Math.exp(-1.6 * dt);
        s.vx *= d;
        s.vy = s.vy * d + 170 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.hx += (s.x - s.hx) * Math.min(1, dt * 16);
        s.hy += (s.y - s.hy) * Math.min(1, dt * 16);
        if (s.life > s.max) sparks.splice(i, 1);
      }
      lacc += (t < 4 ? 3.2 : 1.1) * dt;
      while (lacc > 1) {
        lacc--;
        lanterns.push({
          x: rand(20, W - 20),
          y: H + 20,
          vy: rand(-22, -38),
          ph: rand(0, 6),
          s: rand(0.8, 1.25),
          age: 0,
        });
      }
      for (let i = lanterns.length - 1; i >= 0; i--) {
        const l = lanterns[i];
        l.age += dt;
        l.y += l.vy * dt;
        l.x += Math.sin(l.age * 0.9 + l.ph) * 8 * dt;
        if (l.y < -30) lanterns.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      g.globalCompositeOperation = "lighter";
      for (const l of lanterns) {
        const fade = Math.min(1, l.age / 1.2, (l.y + 20) / 80);
        const fl = 0.85 + 0.15 * Math.sin(l.age * 9 + l.ph);
        g.globalAlpha = A * fade * 0.55 * fl;
        blit(g, "#ff9a3c", l.x, l.y, 20 * l.s);
        g.globalAlpha = A * fade * 0.95;
        const w = 6 * l.s,
          h = 8 * l.s;
        const lg = g.createLinearGradient(0, l.y - h / 2, 0, l.y + h / 2);
        lg.addColorStop(0, "#ffe0a0");
        lg.addColorStop(1, "#ff7a1a");
        g.fillStyle = lg;
        g.beginPath();
        g.roundRect(l.x - w / 2, l.y - h / 2, w, h, 2 * l.s);
        g.fill();
      }
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = A * Math.min(1, t / 0.6) * 0.5;
      g.strokeStyle = "rgba(255,220,170,.55)";
      g.lineWidth = 1;
      for (const [a, b, sag] of wires) {
        g.beginPath();
        g.moveTo(a, 2);
        g.quadraticCurveTo((a + b) / 2, 2 + sag * 2, b, 2);
        g.stroke();
      }
      g.globalCompositeOperation = "lighter";
      for (const b of bulbs) {
        const on = Math.max(0, Math.min(1, (t - b.on * 1.1) / 0.25));
        if (on <= 0) continue;
        const tw = 0.6 + 0.4 * Math.sin(t * b.rate + b.ph);
        g.globalAlpha = A * on * tw * 0.85;
        blit(g, b.col, b.x, b.y, 11);
        g.globalAlpha = A * on;
        blit(g, "#fff8e6", b.x, b.y, 2.4);
      }
      g.lineCap = "round";
      for (const s of sparks) {
        const k = 1 - s.life / s.max;
        g.globalAlpha = A * k;
        g.strokeStyle = s.col;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(s.hx, s.hy);
        g.lineTo(s.x, s.y);
        g.stroke();
      }
      if (t < 3.3) {
        g.globalAlpha =
          A * Math.min(1, (3.3 - t) * 2) * (0.75 + 0.25 * Math.sin(t * 40));
        blit(g, "#ffcf7a", ox, oy, 30);
      }
    },
  );
}

// ───────────── Colours ─────────────
function coloursFx({ W, H, ox, oy, sfx }: Ctx): Fx {
  const COLS = [
    "#ff2d95",
    "#ffd60a",
    "#2ecc71",
    "#0a84ff",
    "#a64dff",
    "#ff8a00",
  ];
  type Cl = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r0: number;
    col: string;
    born: number;
  };
  type Du = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    s: number;
    col: string;
    born: number;
  };
  const clouds: Cl[] = [],
    dust: Du[] = [];
  const times = [0, 0.35, 0.7, 1.05, 1.45, 1.85];
  const spots = times.map((_, i) =>
    i === 0 ? [ox, oy] : [rand(W * 0.12, W * 0.88), rand(H * 0.12, H * 0.8)],
  );
  const cols = [...COLS].sort(() => Math.random() - 0.5);
  let t = 0,
    fired = 0;
  const burst = (i: number) => {
    const [x, y] = spots[i],
      col = cols[i % cols.length];
    for (let k = 0; k < 13; k++) {
      const a = rand(0, Math.PI * 2),
        sp = rand(40, 170);
      clouds.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r0: rand(14, 26),
        col,
        born: t,
      });
    }
    for (let k = 0; k < 44; k++) {
      const a = rand(0, Math.PI * 2),
        sp = rand(120, 380);
      dust.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        s: rand(0.8, 2.2),
        col,
        born: t,
      });
    }
    sfx.whoosh(1300, 200, { dur: 0.4, gain: 0.05 });
    sfx.note(pick([659, 784, 880, 988, 1175]), {
      dur: 0.5,
      gain: 0.025,
      bell: 0.5,
    });
  };
  return fxOf(
    (dt) => {
      t += dt;
      while (fired < times.length && t >= times[fired]) burst(fired++);
      const d = Math.exp(-2.4 * dt);
      for (const c of clouds) {
        c.vx *= d;
        c.vy = c.vy * d - 6 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
      }
      for (const p of dust) {
        p.vx *= Math.exp(-2 * dt);
        p.vy = p.vy * Math.exp(-2 * dt) + 60 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      return t < 6.5;
    },
    (g, A) => {
      g.globalCompositeOperation = "multiply";
      for (const c of clouds) {
        const age = t - c.born;
        const r = c.r0 + 72 * (1 - Math.exp(-age * 1.5));
        const a =
          Math.min(1, age * 6) * Math.max(0, 1 - Math.max(0, age - 2.2) / 1.8);
        g.globalAlpha = A * a * 0.34;
        blit(g, c.col, c.x, c.y, r);
      }
      g.globalCompositeOperation = "source-over";
      for (const p of dust) {
        const age = t - p.born;
        const a = Math.max(0, 1 - age / 1.8);
        if (a <= 0) continue;
        g.globalAlpha = A * a * 0.8;
        g.fillStyle = p.col;
        g.beginPath();
        g.arc(p.x, p.y, p.s, 0, Math.PI * 2);
        g.fill();
      }
    },
  );
}

function drawPetal(
  g: CanvasRenderingContext2D,
  shape: string,
  s: number,
  col: string,
) {
  g.fillStyle = col;
  g.beginPath();
  if (shape === "clover") {
    for (let k = 0; k < 3; k++) {
      g.save();
      g.rotate((k * Math.PI * 2) / 3);
      g.moveTo(0, 0);
      g.bezierCurveTo(-s * 0.9, -s * 0.5, -s * 0.55, -s * 1.25, 0, -s * 0.75);
      g.bezierCurveTo(s * 0.55, -s * 1.25, s * 0.9, -s * 0.5, 0, 0);
      g.restore();
    }
    g.fill();
    g.strokeStyle = lift(col, -0.3);
    g.lineWidth = Math.max(0.6, s * 0.12);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(s * 0.2, s * 0.6, s * 0.1, s * 1.05);
    g.stroke();
  } else if (shape === "leaf") {
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2 - Math.PI / 2;
      const lobe = Math.pow(Math.abs(Math.cos((th + Math.PI / 2) * 2.5)), 0.6);
      const r =
        s *
        (0.55 + 0.6 * lobe) *
        (th > Math.PI * 0.3 && th < Math.PI * 0.7 ? 0.55 : 1);
      const x = Math.cos(th) * r,
        y = Math.sin(th) * r;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = lift(col, -0.28);
    g.lineWidth = Math.max(0.5, s * 0.08);
    g.beginPath();
    g.moveTo(0, s * 1.1);
    g.lineTo(0, -s * 0.9);
    g.moveTo(0, 0);
    g.lineTo(-s * 0.7, -s * 0.45);
    g.moveTo(0, 0);
    g.lineTo(s * 0.7, -s * 0.45);
    g.stroke();
  } else if (shape === "marigold") {
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const r =
        s * (0.8 + 0.2 * Math.sin(th * 9)) * (0.92 + 0.08 * Math.sin(th * 23));
      if (i) g.lineTo(Math.cos(th) * r, Math.sin(th) * r);
      else g.moveTo(Math.cos(th) * r, Math.sin(th) * r);
    }
    g.closePath();
    g.fill();
    g.fillStyle = lift(col, -0.22);
    g.beginPath();
    g.arc(0, 0, s * 0.42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = lift(col, 0.25);
    g.beginPath();
    g.arc(-s * 0.12, -s * 0.12, s * 0.16, 0, Math.PI * 2);
    g.fill();
  } else {
    g.moveTo(0, -s);
    g.lineTo(s * 0.18, -s * 0.78);
    g.bezierCurveTo(s * 0.9, -s * 0.7, s * 0.75, s * 0.75, 0, s);
    g.bezierCurveTo(
      -s * 0.75,
      s * 0.75,
      -s * 0.9,
      -s * 0.7,
      -s * 0.18,
      -s * 0.78,
    );
    g.closePath();
    g.fill();
  }
}

// ───────────── Petals / Thai Pongal / Avurudu Eve / Earth Day ─────────────
function petalsFx({ W, H, ox, oy, sfx, o }: Ctx): Fx {
  const PAL = o?.pal ?? ["#ffc4d4", "#ffb0c4", "#ffd9e3"];
  const shape = o?.shape ?? "petal";
  type Pt = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    rot: number;
    vr: number;
    fl: number;
    vf: number;
    s: number;
    age: number;
    col: string;
  };
  const ps: Pt[] = [];
  for (let i = 0; i < 20; i++) {
    const a = rand(0, Math.PI * 2),
      sp = rand(40, 140);
    ps.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      rot: rand(0, 6),
      vr: rand(-2, 2),
      fl: rand(0, 6),
      vf: rand(3, 6),
      s: rand(4, 7) * (shape === "petal" ? 1 : 1.35),
      age: 0,
      col: pick(PAL),
    });
  }
  let t = 0,
    acc = 0;
  sfx.whoosh(380, 900, { dur: 1.6, gain: 0.02 });
  [880, 988, 1175, 1319, 1568].forEach((f, i) =>
    sfx.note(f, { at: i * 0.22, dur: 1, gain: 0.02, bell: 0.5 }),
  );
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 5 ? 20 : 2.5) * dt;
      while (acc > 1) {
        acc--;
        const fromLeft = Math.random() < 0.35;
        ps.push({
          x: fromLeft ? -16 : rand(-20, W * 0.85),
          y: fromLeft ? rand(0, H * 0.6) : -16,
          vx: rand(28, 60),
          vy: rand(26, 54),
          rot: rand(0, 6),
          vr: rand(-2, 2),
          fl: rand(0, 6),
          vf: rand(3, 6),
          s: rand(4, 7.5) * (shape === "petal" ? 1 : 1.35),
          age: 0,
          col: pick(PAL),
        });
      }
      const gust = 24 + Math.sin(t * 0.7) * 22;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.age += dt;
        p.vx += (gust - p.vx) * Math.min(1, dt * 0.8);
        p.vy += (42 - p.vy) * Math.min(1, dt * 0.8);
        p.fl += p.vf * dt;
        p.rot += p.vr * dt;
        p.x += (p.vx + Math.sin(p.fl * 0.6) * 18) * dt;
        p.y += p.vy * dt;
        if (p.y > H + 20 || p.x > W + 20) ps.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      for (const p of ps) {
        const c = Math.cos(p.fl);
        g.globalAlpha = A * Math.min(1, p.age * 3) * 0.95;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.scale(1, Math.max(0.15, Math.abs(c)));
        drawPetal(g, shape, p.s, c > 0 ? p.col : lift(p.col, -0.15));
        g.restore();
      }
    },
  );
}

// ───────────── Balloons ─────────────
function balloonsFx(c: Ctx): Fx {
  const { W, H, sfx } = c;
  const COLS = [
    "#ff375f",
    "#0a84ff",
    "#ffcc00",
    "#30d158",
    "#bf5af2",
    "#ff9f0a",
  ];
  type Bn = {
    x: number;
    y: number;
    vy: number;
    r: number;
    col: string;
    ph: number;
    delay: number;
    age: number;
  };
  const bs: Bn[] = Array.from({ length: 11 }, (_, i) => ({
    x: ((i + 0.5) / 11) * W + rand(-10, 10),
    y: H + 40,
    vy: rand(-80, -130),
    r: rand(13, 19),
    col: COLS[i % COLS.length],
    ph: rand(0, 6),
    delay: rand(0, 1.6),
    age: 0,
  }));
  const conf = confettiFx(c, 90, 0, true);
  let t = 0;
  sfx.note(200, { glide: 90, dur: 0.12, gain: 0.1, bell: 0 });
  [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
    sfx.note(f, { at: 0.1 + i * 0.12, dur: 0.6, gain: 0.03, bell: 0.5 }),
  );
  return fxOf(
    (dt) => {
      t += dt;
      const more = conf.step(dt);
      let up = false;
      for (const b of bs) {
        if (t < b.delay) {
          up = true;
          continue;
        }
        b.age += dt;
        b.vy -= 8 * dt;
        b.y += b.vy * dt;
        b.x += Math.sin(b.age * 1.4 + b.ph) * 12 * dt;
        if (b.y > -80) up = true;
      }
      return more || up;
    },
    (g, A) => {
      for (const b of bs) {
        if (t < b.delay) continue;
        const sx = b.x + Math.sin(b.age * 2 + b.ph) * 6;
        g.globalAlpha = A * 0.5;
        g.strokeStyle = "#8e8e93";
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(b.x, b.y + b.r * 1.2);
        g.quadraticCurveTo(
          sx + 6,
          b.y + b.r * 1.2 + 24,
          sx,
          b.y + b.r * 1.2 + 50,
        );
        g.stroke();
        g.globalAlpha = A;
        const gr = g.createRadialGradient(
          b.x - b.r * 0.35,
          b.y - b.r * 0.45,
          1,
          b.x,
          b.y,
          b.r * 1.25,
        );
        gr.addColorStop(0, lift(b.col, 0.45));
        gr.addColorStop(0.45, b.col);
        gr.addColorStop(1, lift(b.col, -0.3));
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(b.x, b.y, b.r, b.r * 1.18, 0, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(b.x, b.y + b.r * 1.12);
        g.lineTo(b.x - 3, b.y + b.r * 1.28);
        g.lineTo(b.x + 3, b.y + b.r * 1.28);
        g.closePath();
        g.fillStyle = lift(b.col, -0.2);
        g.fill();
        g.globalAlpha = A * 0.55;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.ellipse(
          b.x - b.r * 0.4,
          b.y - b.r * 0.5,
          b.r * 0.18,
          b.r * 0.3,
          -0.5,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      conf.draw(g, A);
    },
  );
}

// ───────────── Full Moon Poya Days: lanterns & moon ─────────────
function lanternsFx(c: Ctx): Fx {
  const { W, H, sfx, o } = c;
  const hang = o?.mode === "hang";
  const PAL = o?.pal ?? ["#ff3b2f", "#e8231b", "#ff5a3c"];
  type Hg = {
    x: number;
    len: number;
    r: number;
    a: number;
    va: number;
    drop: number;
    delay: number;
  };
  const hung: Hg[] = hang
    ? [0.1, 0.3, 0.7, 0.9].map((u, i) => ({
        x: u * W,
        len: [34, 54, 46, 30][i],
        r: [15, 18, 17, 14][i],
        a: rand(-0.4, 0.4),
        va: 0,
        drop: 0,
        delay: i * 0.12,
      }))
    : [];
  type Rs = {
    x: number;
    y: number;
    vy: number;
    ph: number;
    s: number;
    age: number;
    col: string;
  };
  const rising: Rs[] = [];
  const gold = hang
    ? confettiFx(
        { ...c, o: { pal: ["#f5c542", "#ffd60a", "#ff3b30", "#e8a400"] } },
        70,
        30,
        true,
      )
    : null;
  let t = 0,
    acc = 0;
  if (hang) {
    for (let i = 0; i < 14; i++)
      sfx.tick({
        at: i * 0.06 + Math.random() * 0.04,
        freq: rand(1800, 3600),
        gain: 0.03,
      });
    [587, 659, 784, 880, 1175].forEach((f, i) =>
      sfx.note(f, { at: 0.5 + i * 0.13, dur: 0.8, gain: 0.03, bell: 0.7 }),
    );
  } else
    [523, 659, 784, 988, 1047].forEach((f, i) =>
      sfx.note(f, { at: i * 0.2, dur: 1.2, gain: 0.024, bell: 0.8 }),
    );
  const lantern = (
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    col: string,
    A: number,
  ) => {
    g.globalAlpha = A * 0.55;
    blit(g, "#ff6a3c", x, y, r * 3.2);
    g.globalAlpha = A;
    const gr = g.createRadialGradient(
      x - r * 0.3,
      y - r * 0.3,
      1,
      x,
      y,
      r * 1.2,
    );
    gr.addColorStop(0, "#ffb08a");
    gr.addColorStop(0.45, col);
    gr.addColorStop(1, lift(col, -0.35));
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.82, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = lift(col, -0.4);
    g.lineWidth = 0.8;
    for (const k of [-0.55, 0, 0.55]) {
      g.beginPath();
      g.ellipse(
        x,
        y,
        r * Math.abs(k) || 0.5,
        r * 0.82,
        0,
        -Math.PI / 2,
        Math.PI / 2,
        k < 0,
      );
      g.stroke();
    }
    g.fillStyle = "#e9b949";
    g.fillRect(x - r * 0.45, y - r * 0.82 - 3, r * 0.9, 4);
    g.fillRect(x - r * 0.45, y + r * 0.82 - 1, r * 0.9, 4);
    g.strokeStyle = "#e9b949";
    g.lineWidth = 1;
    for (let k = -2; k <= 2; k++) {
      g.beginPath();
      g.moveTo(x + k * 1.6, y + r * 0.82 + 3);
      g.lineTo(x + k * 1.9, y + r * 0.82 + 3 + r * 0.9);
      g.stroke();
    }
  };
  return fxOf(
    (dt) => {
      t += dt;
      gold?.step(dt);
      for (const h of hung) {
        if (t < h.delay) continue;
        h.drop = Math.min(1, h.drop + dt * 2.2);
        h.va +=
          (-9.8 / (h.len / 30 + 1)) * Math.sin(h.a) * dt +
          Math.sin(t * 0.8 + h.x) * 0.3 * dt;
        h.va *= Math.exp(-0.6 * dt);
        h.a += h.va * dt;
      }
      if (!hang) {
        acc += (t < 4 ? 3.2 : 0.9) * dt;
        while (acc > 1) {
          acc--;
          rising.push({
            x: rand(18, W - 18),
            y: H + 30,
            vy: rand(-24, -42),
            ph: rand(0, 6),
            s: rand(0.75, 1.3),
            age: 0,
            col: pick(PAL),
          });
        }
        for (let i = rising.length - 1; i >= 0; i--) {
          const l = rising[i];
          l.age += dt;
          l.y += l.vy * dt;
          l.x += Math.sin(l.age * 0.8 + l.ph) * 9 * dt;
          if (l.y < -40) rising.splice(i, 1);
        }
      }
      return true;
    },
    (g, A) => {
      gold?.draw(g, A);
      for (const l of rising) {
        const fade = Math.min(1, l.age / 1.2, (l.y + 30) / 90);
        const fl = 0.85 + 0.15 * Math.sin(l.age * 8 + l.ph);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = A * fade * 0.5 * fl;
        blit(g, l.col, l.x, l.y, 26 * l.s);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = A * fade;
        const w = 11 * l.s,
          h = 14 * l.s;
        const lg = g.createLinearGradient(0, l.y - h / 2, 0, l.y + h / 2);
        lg.addColorStop(0, lift(l.col, 0.5));
        lg.addColorStop(1, l.col);
        g.fillStyle = lg;
        g.beginPath();
        g.roundRect(l.x - w / 2, l.y - h / 2, w, h, [w * 0.45, w * 0.45, 2, 2]);
        g.fill();
        g.globalAlpha = A * fade * 0.9;
        g.fillStyle = "#fff6d8";
        g.beginPath();
        g.ellipse(l.x, l.y + h * 0.28, w * 0.18, h * 0.12, 0, 0, Math.PI * 2);
        g.fill();
      }
    },
    (g, A) => {
      if (o?.moon) {
        const mx = W * 0.8,
          my = H * 0.14,
          rise = Math.min(1, t / 1.4);
        g.globalAlpha = A * rise * 0.5;
        blit(g, "#ffd58a", mx, my, 120);
        g.globalAlpha = A * rise;
        const mg = g.createRadialGradient(mx - 6, my - 6, 2, mx, my, 26);
        mg.addColorStop(0, "#fff8df");
        mg.addColorStop(1, "#ffd88a");
        g.fillStyle = mg;
        g.beginPath();
        g.arc(mx, my, 26, 0, Math.PI * 2);
        g.fill();
      }
      for (const h of hung) {
        if (t < h.delay) continue;
        const e = 1 - Math.pow(1 - h.drop, 3);
        const len = h.len * e;
        const x = h.x + Math.sin(h.a) * len,
          y = -4 + Math.cos(h.a) * len + h.r * 0.82;
        g.globalAlpha = A * 0.8;
        g.strokeStyle = "#e9b949";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(h.x, -4);
        g.lineTo(x, y - h.r * 0.82 - 3);
        g.stroke();
        lantern(g, x, y, h.r, PAL[0], A);
      }
    },
  );
}

// ───────────── Eid & Milad-un-Nabi: crescent, stars & fanous ─────────────
function crescentFx({ W, H, ox, oy, sfx }: Ctx): Fx {
  const stars = Array.from({ length: 70 }, () => ({
    x: rand(0, W),
    y: rand(0, H * 0.85),
    r: rand(0.4, 1.3),
    ph: rand(0, 6),
    f: rand(1, 3),
  }));
  type Fn = {
    x: number;
    len: number;
    a: number;
    va: number;
    s: number;
    col: string;
  };
  const fanous: Fn[] = [
    { x: W * 0.07, len: 52, a: 0.25, va: 0, s: 1, col: "#ffcf6a" },
    { x: W * 0.17, len: 30, a: -0.2, va: 0, s: 0.75, col: "#6ad1ff" },
    { x: W * 0.95, len: 40, a: -0.3, va: 0, s: 0.9, col: "#ff8fb1" },
  ];
  type Sp = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    max: number;
    s: number;
    rot: number;
  };
  const sparks: Sp[] = [];
  for (let i = 0; i < 26; i++) {
    const a = rand(0, Math.PI * 2),
      sp = rand(40, 150);
    sparks.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      max: rand(1.4, 2.6),
      s: rand(2, 4),
      rot: rand(0, 1),
    });
  }
  let t = 0;
  [440, 554, 659, 880].forEach((f, i) =>
    sfx.note(f, {
      at: i * 0.22,
      dur: 1.4,
      gain: 0.025,
      bell: 0.9,
      type: "triangle",
    }),
  );
  const star4 = (
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    rot: number,
  ) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const r = k % 2 ? s * 0.28 : s,
        th = (k / 8) * Math.PI * 2;
      if (k) g.lineTo(Math.cos(th) * r, Math.sin(th) * r);
      else g.moveTo(Math.cos(th) * r, Math.sin(th) * r);
    }
    g.closePath();
    g.fill();
    g.restore();
  };
  return fxOf(
    (dt) => {
      t += dt;
      for (const f of fanous) {
        f.va += -6 * Math.sin(f.a) * dt + Math.sin(t * 0.7 + f.x) * 0.25 * dt;
        f.va *= Math.exp(-0.5 * dt);
        f.a += f.va * dt;
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt;
        p.vx *= Math.exp(-1.8 * dt);
        p.vy = p.vy * Math.exp(-1.8 * dt) + 14 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += dt;
        if (p.life > p.max) sparks.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      g.fillStyle = "#ffe7a3";
      for (const p of sparks) {
        const k = 1 - p.life / p.max;
        g.globalAlpha = A * k * (0.6 + 0.4 * Math.sin(p.life * 14));
        star4(g, p.x, p.y, p.s * (0.6 + 0.4 * k), p.rot);
      }
    },
    (g, A) => {
      const intro = Math.min(1, t / 1.2);
      for (const s of stars) {
        g.globalAlpha =
          A * intro * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.f + s.ph)));
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.fill();
      }
      const mx = W * 0.8,
        my = H * 0.14 + 10 * (1 - intro),
        mr = 22;
      g.globalAlpha = A * intro * 0.45;
      blit(g, "#ffe39a", mx, my, mr * 4);
      g.globalAlpha = A * intro;
      g.fillStyle = "#ffe9a8";
      g.beginPath();
      g.arc(mx, my, mr, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.arc(mx + mr * 0.42, my - mr * 0.18, mr * 0.86, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "#ffe9a8";
      star4(g, mx + mr * 0.55, my - mr * 0.05, 5, 0);
      for (const f of fanous) {
        const x = f.x + Math.sin(f.a) * f.len * intro,
          y = Math.cos(f.a) * f.len * intro,
          s = f.s;
        g.globalAlpha = A * intro * 0.7;
        g.strokeStyle = "#d9b66a";
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(f.x, 0);
        g.lineTo(x, y);
        g.stroke();
        g.save();
        g.translate(x, y);
        g.rotate(-f.a);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = A * intro * (0.55 + 0.1 * Math.sin(t * 6 + f.x));
        blit(g, f.col, 0, 16 * s, 26 * s);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = A * intro;
        g.fillStyle = "#c9a24a";
        g.beginPath();
        g.moveTo(-3 * s, 0);
        g.lineTo(3 * s, 0);
        g.lineTo(7 * s, 6 * s);
        g.lineTo(-7 * s, 6 * s);
        g.closePath();
        g.fill();
        const gg = g.createLinearGradient(0, 6 * s, 0, 24 * s);
        gg.addColorStop(0, lift(f.col, 0.5));
        gg.addColorStop(1, f.col);
        g.fillStyle = gg;
        g.beginPath();
        g.moveTo(-7 * s, 6 * s);
        g.lineTo(7 * s, 6 * s);
        g.lineTo(5 * s, 24 * s);
        g.lineTo(-5 * s, 24 * s);
        g.closePath();
        g.fill();
        g.strokeStyle = "#c9a24a";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, 6 * s);
        g.lineTo(0, 24 * s);
        g.stroke();
        g.fillStyle = "#c9a24a";
        g.beginPath();
        g.moveTo(-6 * s, 24 * s);
        g.lineTo(6 * s, 24 * s);
        g.lineTo(0, 30 * s);
        g.closePath();
        g.fill();
        g.restore();
      }
    },
  );
}

// ───────────── Candles ─────────────
function candlesFx({ W, H, sfx, o }: Ctx): Fx {
  const kinara = o?.kind === "kinara";
  const n = kinara ? 7 : 9;
  const span = Math.min(W * 0.72, 300),
    x0 = (W - span) / 2,
    base = H * 0.66;
  const order = kinara ? [3, 2, 4, 1, 5, 0, 6] : [4, 8, 7, 6, 5, 3, 2, 1, 0];
  const cols = kinara
    ? [
        "#e53935",
        "#e53935",
        "#e53935",
        "#d4a017",
        "#a855f7",
        "#a855f7",
        "#a855f7",
      ]
    : Array.from({ length: 9 }, (_, i) => (i === 4 ? "#e8eefc" : "#bcd0ff"));
  const lit = new Array(n).fill(-1);
  order.forEach((k, i) => (lit[k] = 0.5 + i * 0.35));
  order.forEach((_, i) =>
    sfx.note([523, 587, 659, 698, 784, 880, 988, 1047, 1175][i], {
      at: 0.5 + i * 0.35,
      dur: 1,
      gain: 0.022,
      bell: 0.9,
    }),
  );
  let t = 0;
  const xs = Array.from({ length: n }, (_, i) => x0 + (i / (n - 1)) * span);
  const top = (i: number) => base - 54 - (kinara ? 0 : i === 4 ? 14 : 0);
  return fxOf(
    (dt) => {
      t += dt;
      return true;
    },
    () => {},
    (g, A) => {
      const intro = Math.min(1, t / 0.8);
      g.globalAlpha = A * intro * 0.5;
      g.strokeStyle = kinara ? "#8a5a2b" : "#d9b66a";
      g.lineWidth = 3;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(xs[0], base - 2);
      g.lineTo(xs[n - 1], base - 2);
      if (!kinara)
        for (let i = 0; i < 4; i++) {
          const a = xs[i],
            b = xs[n - 1 - i],
            mid = (a + b) / 2;
          g.moveTo(a, base - 2);
          g.quadraticCurveTo(a, base + 30 - i * 5, mid, base + 30 - i * 5);
          g.quadraticCurveTo(b, base + 30 - i * 5, b, base - 2);
        }
      g.moveTo(W / 2, base - 2);
      g.lineTo(W / 2, base + 44);
      g.moveTo(W / 2 - 22, base + 46);
      g.lineTo(W / 2 + 22, base + 46);
      g.stroke();
      for (let i = 0; i < n; i++) {
        const x = xs[i],
          tp = top(i);
        g.globalAlpha = A * intro * 0.85;
        g.fillStyle = cols[i];
        g.fillRect(x - 3, tp, 6, base - 4 - tp);
        g.globalAlpha = A * intro * 0.35;
        g.fillStyle = "#ffffff";
        g.fillRect(x - 3, tp, 1.6, base - 4 - tp);
        const on =
          lit[i] >= 0 ? Math.max(0, Math.min(1, (t - lit[i]) / 0.25)) : 0;
        if (on <= 0) continue;
        const fl =
          Math.sin(t * 13 + i * 1.7) * 0.6 + Math.sin(t * 7.3 + i) * 0.4;
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = A * on * (0.6 + 0.08 * fl);
        blit(g, "#ffb347", x, tp - 8, 34);
        g.globalCompositeOperation = "source-over";
        g.save();
        g.translate(x, tp - 2);
        g.rotate(fl * 0.06);
        const h = 13 * on * (1 + 0.06 * fl);
        const fg = g.createLinearGradient(0, -h, 0, 0);
        fg.addColorStop(0, "#fff4c8");
        fg.addColorStop(0.55, "#ffc04d");
        fg.addColorStop(1, "#ff7a1a");
        g.globalAlpha = A * on;
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(0, -h);
        g.bezierCurveTo(4, -h * 0.5, 4, -1, 0, 0);
        g.bezierCurveTo(-4, -1, -4, -h * 0.5, 0, -h);
        g.fill();
        g.restore();
      }
    },
  );
}

// ───────────── Kites ─────────────
function kitesFx({ W, H, sfx, o }: Ctx): Fx {
  const PAL = o?.pal ?? [
    "#ff3b30",
    "#ffcc00",
    "#0a84ff",
    "#ff2d95",
    "#30d158",
    "#ff9500",
    "#af52de",
  ];
  type Kt = {
    x: number;
    y: number;
    vy: number;
    s: number;
    ph: number;
    col: string;
    col2: string;
    age: number;
    anchor: number;
    tail: [number, number][];
  };
  const ks: Kt[] = [];
  let t = 0,
    acc = 3;
  sfx.whoosh(300, 900, { dur: 1.4, gain: 0.025 });
  [659, 784, 988, 1175, 1319].forEach((f, i) =>
    sfx.note(f, { at: 0.2 + i * 0.16, dur: 0.8, gain: 0.025, bell: 0.6 }),
  );
  const add = () => {
    const x = rand(30, W - 30);
    ks.push({
      x,
      y: H + 30,
      vy: rand(-38, -62),
      s: rand(10, 16),
      ph: rand(0, 6),
      col: pick(PAL),
      col2: pick(PAL),
      age: 0,
      anchor: rand(0, W),
      tail: Array.from({ length: 7 }, () => [x, H + 40] as [number, number]),
    });
  };
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 3 ? 2.6 : 0.6) * dt;
      while (acc > 1) {
        acc--;
        add();
      }
      for (let i = ks.length - 1; i >= 0; i--) {
        const k = ks[i];
        k.age += dt;
        k.y += k.vy * dt;
        k.x += Math.sin(k.age * 1.3 + k.ph) * 22 * dt;
        let px = k.x,
          py = k.y + k.s * 1.25;
        for (const p of k.tail) {
          p[0] += (px - p[0]) * Math.min(1, dt * 9);
          p[1] += (py + 5 - p[1]) * Math.min(1, dt * 9);
          px = p[0];
          py = p[1];
        }
        if (k.y < -80) ks.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      for (const k of ks) {
        const tilt = Math.sin(k.age * 1.3 + k.ph) * 0.25;
        g.globalAlpha = A * 0.35;
        g.strokeStyle = "#8e8e93";
        g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(k.x, k.y + k.s * 0.4);
        g.quadraticCurveTo(
          (k.x + k.anchor) / 2,
          (k.y + H) / 2 + 40,
          k.anchor,
          H + 10,
        );
        g.stroke();
        g.globalAlpha = A;
        g.strokeStyle = k.col2;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(k.x, k.y + k.s * 1.25);
        for (const p of k.tail) g.lineTo(p[0], p[1]);
        g.stroke();
        g.fillStyle = k.col2;
        k.tail.forEach((p, j) => {
          if (j % 2) return;
          g.beginPath();
          g.moveTo(p[0] - 3, p[1] - 2);
          g.lineTo(p[0] + 3, p[1] + 2);
          g.lineTo(p[0] + 3, p[1] - 2);
          g.lineTo(p[0] - 3, p[1] + 2);
          g.closePath();
          g.fill();
        });
        g.save();
        g.translate(k.x, k.y);
        g.rotate(tilt);
        const s = k.s;
        g.beginPath();
        g.moveTo(0, -s);
        g.lineTo(s * 0.8, 0);
        g.lineTo(0, s * 1.25);
        g.lineTo(-s * 0.8, 0);
        g.closePath();
        g.fillStyle = k.col;
        g.fill();
        g.beginPath();
        g.moveTo(0, -s);
        g.lineTo(s * 0.8, 0);
        g.lineTo(0, 0);
        g.closePath();
        g.fillStyle = lift(k.col, 0.25);
        g.fill();
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-s * 0.8, 0);
        g.lineTo(0, s * 1.25);
        g.closePath();
        g.fillStyle = lift(k.col, -0.2);
        g.fill();
        g.strokeStyle = "rgba(0,0,0,.25)";
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(0, -s);
        g.lineTo(0, s * 1.25);
        g.moveTo(-s * 0.8, 0);
        g.lineTo(s * 0.8, 0);
        g.stroke();
        g.restore();
      }
    },
  );
}

// ───────────── Easter: painted eggs ─────────────
function eggsFx({ W, H, sfx }: Ctx): Fx {
  const PAL = [
    "#ffb3c7",
    "#a8d8ff",
    "#ffe08a",
    "#b9f2b0",
    "#d9c2ff",
    "#ffc9a3",
  ];
  type Eg = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    rot: number;
    vr: number;
    s: number;
    col: string;
    pat: number;
    delay: number;
    rest: boolean;
  };
  const floor = H - 4;
  const eggs: Eg[] = Array.from({ length: 11 }, (_, i) => ({
    x: ((i + 0.5) / 11) * W + rand(-8, 8),
    y: -30,
    vx: rand(-20, 20),
    vy: 0,
    rot: rand(-0.6, 0.6),
    vr: rand(-3, 3),
    s: rand(11, 15),
    col: PAL[i % PAL.length],
    pat: i % 3,
    delay: rand(0, 1.4),
    rest: false,
  }));
  let t = 0;
  const bounced = new Set<Eg>();
  return fxOf(
    (dt) => {
      t += dt;
      for (const e of eggs) {
        if (t < e.delay || e.rest) continue;
        e.vy += 900 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.rot += e.vr * dt;
        const bottom = floor - e.s * 1.15;
        if (e.y > bottom) {
          e.y = bottom;
          if (!bounced.has(e)) {
            bounced.add(e);
            sfx.note(rand(700, 1100), {
              dur: 0.12,
              gain: 0.03,
              bell: 0.3,
              type: "triangle",
            });
          }
          e.vy *= -0.38;
          e.vx *= 0.7;
          e.vr = e.vr * 0.5 - e.rot * 3;
          if (Math.abs(e.vy) < 30) {
            e.vy = 0;
            e.rest = true;
          }
        }
        if (e.rest) e.rot *= 0.5;
      }
      for (const e of eggs)
        if (e.rest) e.rot += (0 - e.rot) * Math.min(1, dt * 4);
      return true;
    },
    () => {},
    (g, A) => {
      for (const e of eggs) {
        if (t < e.delay) continue;
        const s = e.s;
        g.save();
        g.translate(e.x, e.y);
        g.rotate(e.rot);
        g.globalAlpha = A * 0.18;
        g.fillStyle = "#000";
        if (e.rest) {
          g.beginPath();
          g.ellipse(0, s * 1.15, s * 0.75, 2.5, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = A;
        const egg = () => {
          g.beginPath();
          g.moveTo(0, -s * 1.15);
          g.bezierCurveTo(
            s * 0.62,
            -s * 1.15,
            s * 0.9,
            -s * 0.1,
            s * 0.85,
            s * 0.35,
          );
          g.bezierCurveTo(s * 0.8, s * 0.95, s * 0.4, s * 1.15, 0, s * 1.15);
          g.bezierCurveTo(
            -s * 0.4,
            s * 1.15,
            -s * 0.8,
            s * 0.95,
            -s * 0.85,
            s * 0.35,
          );
          g.bezierCurveTo(
            -s * 0.9,
            -s * 0.1,
            -s * 0.62,
            -s * 1.15,
            0,
            -s * 1.15,
          );
          g.closePath();
        };
        egg();
        const gr = g.createRadialGradient(
          -s * 0.35,
          -s * 0.5,
          1,
          0,
          0,
          s * 1.4,
        );
        gr.addColorStop(0, lift(e.col, 0.5));
        gr.addColorStop(0.5, e.col);
        gr.addColorStop(1, lift(e.col, -0.18));
        g.fillStyle = gr;
        g.fill();
        g.save();
        egg();
        g.clip();
        const deco = lift(e.col, -0.35);
        g.fillStyle = deco;
        g.strokeStyle = deco;
        g.lineWidth = 1.6;
        if (e.pat === 0) {
          g.beginPath();
          for (let k = -6; k <= 6; k++)
            g.lineTo(k * s * 0.18, (k % 2 ? -1 : 1) * s * 0.14);
          g.stroke();
          g.fillRect(-s, s * 0.45, s * 2, 2);
        } else if (e.pat === 1) {
          for (const [dx, dy] of [
            [-0.35, -0.4],
            [0.3, -0.2],
            [-0.25, 0.3],
            [0.35, 0.55],
            [0, 0.05],
            [-0.5, 0.75],
          ]) {
            g.beginPath();
            g.arc(dx * s, dy * s, s * 0.11, 0, Math.PI * 2);
            g.fill();
          }
        } else {
          g.fillRect(-s, -s * 0.25, s * 2, s * 0.16);
          g.fillRect(-s, s * 0.25, s * 2, s * 0.16);
          g.fillStyle = "#ffffff";
          g.globalAlpha = A * 0.7;
          g.fillRect(-s, s * 0.02, s * 2, s * 0.08);
        }
        g.restore();
        g.globalAlpha = A * 0.55;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.ellipse(
          -s * 0.32,
          -s * 0.55,
          s * 0.14,
          s * 0.26,
          -0.4,
          0,
          Math.PI * 2,
        );
        g.fill();
        g.restore();
      }
    },
  );
}

// ───────────── Bonfire ─────────────
function bonfireFx({ W, H, ox, sfx }: Ctx): Fx {
  type Em = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    max: number;
    s: number;
    ph: number;
  };
  const em: Em[] = [];
  const cx = W / 2,
    base = H + 6;
  let t = 0,
    acc = 0;
  sfx.whoosh(200, 900, { dur: 1.2, gain: 0.05 });
  sfx.note(98, { dur: 1.6, gain: 0.05, bell: 0, type: "triangle", glide: 82 });
  for (let i = 0; i < 30; i++)
    sfx.tick({
      at: 0.3 + Math.random() * 3,
      freq: rand(1500, 4000),
      gain: 0.012,
    });
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 4 ? 70 : 28) * dt;
      while (acc > 1) {
        acc--;
        const fromDate = t < 1.2 && Math.random() < 0.3;
        em.push({
          x: fromDate ? ox : cx + rand(-W * 0.3, W * 0.3),
          y: fromDate ? H * 0.5 : base - rand(0, 20),
          vx: rand(-20, 20),
          vy: rand(-60, -150),
          life: 0,
          max: rand(1.4, 3.4),
          s: rand(0.8, 2.2),
          ph: rand(0, 6),
        });
      }
      for (let i = em.length - 1; i >= 0; i--) {
        const e = em[i];
        e.life += dt;
        e.vx += Math.sin(e.life * 3 + e.ph) * 50 * dt;
        e.vy *= Math.exp(-0.25 * dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.life > e.max) em.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      g.globalCompositeOperation = "lighter";
      for (const e of em) {
        const k = 1 - e.life / e.max;
        const tw = 0.6 + 0.4 * Math.sin(e.life * 20 + e.ph);
        g.globalAlpha = A * k * tw;
        blit(g, k > 0.5 ? "#ffcf6a" : "#ff6a1a", e.x, e.y, e.s * 3.4);
      }
    },
    (g, A) => {
      const intro = Math.min(1, t / 1);
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = A * intro * (0.55 + 0.08 * Math.sin(t * 9));
      blit(g, "#ff7a1a", cx, base, W * 0.55);
      for (let i = 0; i < 9; i++) {
        const x = cx + (i - 4) * (W * 0.055);
        const h =
          (60 - Math.abs(i - 4) * 10) *
          intro *
          (0.8 + 0.25 * Math.sin(t * (7 + i) + i * 2));
        const fg = g.createLinearGradient(0, base - h, 0, base);
        fg.addColorStop(0, "rgba(255,240,180,0)");
        fg.addColorStop(0.3, "rgba(255,200,90,.55)");
        fg.addColorStop(1, "rgba(255,90,20,.75)");
        g.globalAlpha = A * 0.8;
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(x - 12, base);
        g.quadraticCurveTo(
          x - 10 + Math.sin(t * 6 + i) * 4,
          base - h * 0.5,
          x + Math.sin(t * 5 + i) * 6,
          base - h,
        );
        g.quadraticCurveTo(
          x + 10 + Math.sin(t * 7 + i) * 4,
          base - h * 0.5,
          x + 12,
          base,
        );
        g.closePath();
        g.fill();
      }
    },
  );
}

// ───────────── Splash ─────────────
function splashFx({ W, H, ox, oy, sfx }: Ctx): Fx {
  type Dr = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    life: number;
  };
  type Rp = { x: number; y: number; age: number; r: number };
  const drops: Dr[] = [],
    ripples: Rp[] = [];
  let t = 0,
    acc = 0;
  const throwAt = (x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + rand(-1.1, 1.1),
        sp = rand(180, 420);
      drops.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: rand(2, 5),
        life: 0,
      });
    }
    sfx.whoosh(1600, 300, { dur: 0.35, gain: 0.05 });
  };
  throwAt(ox, oy, 34);
  const bursts = [0.7, 1.4, 2.2, 3];
  let fired = 0;
  return fxOf(
    (dt) => {
      t += dt;
      while (fired < bursts.length && t >= bursts[fired]) {
        throwAt(rand(W * 0.15, W * 0.85), H + 4, 22);
        fired++;
      }
      acc += (t < 4 ? 14 : 0) * dt;
      while (acc > 1) {
        acc--;
        drops.push({
          x: rand(0, W),
          y: -10,
          vx: rand(-10, 10),
          vy: rand(200, 320),
          r: rand(1.5, 3),
          life: 0,
        });
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life += dt;
        d.vy += 620 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.vy > 0 && d.life > 0.25 && Math.random() < dt * 1.6) {
          ripples.push({ x: d.x, y: d.y, age: 0, r: d.r * 3 });
          if (Math.random() < 0.3)
            sfx.tick({ freq: rand(1200, 2400), gain: 0.012 });
          drops.splice(i, 1);
          continue;
        }
        if (d.y > H + 20) drops.splice(i, 1);
      }
      for (let i = ripples.length - 1; i >= 0; i--)
        if ((ripples[i].age += dt) > 1) ripples.splice(i, 1);
      return t < 7 || drops.length + ripples.length > 0;
    },
    (g, A) => {
      for (const r of ripples) {
        const k = r.age;
        g.globalAlpha = A * (1 - k) * 0.6;
        g.strokeStyle = "#3aa0ff";
        g.lineWidth = 1.2;
        g.beginPath();
        g.ellipse(
          r.x,
          r.y,
          r.r + k * 18,
          (r.r + k * 18) * 0.45,
          0,
          0,
          Math.PI * 2,
        );
        g.stroke();
      }
      for (const d of drops) {
        const sp = Math.hypot(d.vx, d.vy),
          a = Math.atan2(d.vy, d.vx);
        g.save();
        g.translate(d.x, d.y);
        g.rotate(a);
        const stretch = 1 + Math.min(1.6, sp / 400);
        g.globalAlpha = A * 0.75;
        const gr = g.createRadialGradient(
          -d.r * 0.3,
          -d.r * 0.3,
          0.5,
          0,
          0,
          d.r * stretch,
        );
        gr.addColorStop(0, "#e9f6ff");
        gr.addColorStop(0.5, "#7cc4ff");
        gr.addColorStop(1, "#2f8ff0");
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(0, 0, d.r * stretch, d.r, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    },
  );
}

// ───────────── Golden glitter (Maha Sivarathri, Binara Poya, Teachers' Day) ─────────────
function glitterFx({ W, H, ox, oy, sfx, o }: Ctx): Fx {
  const PAL = o?.pal ?? ["#ffd76a", "#fff1c2", "#ffb84d"];
  type Gl = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    s: number;
    rot: number;
    vr: number;
    ph: number;
    f: number;
    col: string;
    age: number;
    max: number;
  };
  const gs: Gl[] = [];
  for (let i = 0; i < 60; i++) {
    const a = rand(0, Math.PI * 2),
      sp = rand(40, 240);
    gs.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      s: rand(2, 5),
      rot: rand(0, 1),
      vr: rand(-1, 1),
      ph: rand(0, 6),
      f: rand(6, 14),
      col: pick(PAL),
      age: 0,
      max: rand(2.5, 5),
    });
  }
  let t = 0,
    acc = 0;
  [784, 988, 1175, 1568, 1976].forEach((f, i) =>
    sfx.note(f, { at: i * 0.1, dur: 1.2, gain: 0.02, bell: 1 }),
  );
  return fxOf(
    (dt) => {
      t += dt;
      acc += (t < 5 ? 26 : 6) * dt;
      while (acc > 1) {
        acc--;
        gs.push({
          x: rand(0, W),
          y: rand(-20, H * 0.3),
          vx: rand(-8, 8),
          vy: rand(10, 30),
          s: rand(1.5, 4),
          rot: rand(0, 1),
          vr: rand(-1, 1),
          ph: rand(0, 6),
          f: rand(5, 12),
          col: pick(PAL),
          age: 0,
          max: rand(3, 6),
        });
      }
      for (let i = gs.length - 1; i >= 0; i--) {
        const p = gs[i];
        p.age += dt;
        p.vx *= Math.exp(-1.5 * dt);
        p.vy = p.vy * Math.exp(-1.5 * dt) + 12 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.age > p.max) gs.splice(i, 1);
      }
      return true;
    },
    (g, A) => {
      g.globalCompositeOperation = "lighter";
      for (const p of gs) {
        const k = Math.min(1, p.age * 3, (p.max - p.age) / 1);
        const tw = Math.pow(0.5 + 0.5 * Math.sin(p.age * p.f + p.ph), 3);
        g.globalAlpha = A * k * (0.25 + 0.75 * tw);
        blit(g, p.col, p.x, p.y, p.s * 2.4);
        if (tw > 0.5) {
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          g.strokeStyle = p.col;
          g.lineWidth = 0.8;
          const l = p.s * 2.2 * tw;
          g.beginPath();
          g.moveTo(-l, 0);
          g.lineTo(l, 0);
          g.moveTo(0, -l);
          g.lineTo(0, l);
          g.stroke();
          g.restore();
        }
      }
    },
  );
}

const MAKERS: Record<Exclude<CalendarEffect, "prank">, (c: Ctx) => Fx> = {
  snow: snowFx,
  fireworks: fireworksFx,
  confetti: (c) => confettiFx(c),
  hearts: heartsFx,
  bats: batsFx,
  lights: lightsFx,
  colours: coloursFx,
  petals: petalsFx,
  balloons: balloonsFx,
  lanterns: lanternsFx,
  crescent: crescentFx,
  candles: candlesFx,
  kites: kitesFx,
  eggs: eggsFx,
  bonfire: bonfireFx,
  splash: splashFx,
  glitter: glitterFx,
};
