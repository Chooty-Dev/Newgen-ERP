'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

/**
 * Realistic, non-interactive snowfall overlay (pure canvas, no extra deps).
 *
 *  - Flakes are real six-armed ice crystals (dendrites, stars, hex plates,
 *    ferns, ...). Each one spins and tumbles in 3D while it falls.
 *  - Every flake has its own depth: far flakes are small, faint & slow,
 *    near flakes are bigger, brighter & faster -> natural parallax.
 *  - Every flake also has its own sway, flutter and speed wobble, and all of
 *    them are pushed by a slowly changing wind with gusts.
 *  - Flakes that reach the bottom settle into a layered, drifting snow bank
 *    with subtle ice-crystal shimmer.
 *
 * Portaled to document.body at z-index 41 so it sits above app chrome
 * while staying behind ChristmasBoard (z-[42]) and modals/toasts (z-50+),
 * without ever blocking clicks.
 */

interface GlobalSnowfallProps {
  /** Number of flakes falling at the same time */
  snowflakeCount?: number;
  /** [min, max] flake radius in px (far -> near) */
  radius?: [number, number];
  /** [min, max] fall speed multiplier (far -> near) */
  speed?: [number, number];
  /** [min, max] wind strength */
  wind?: [number, number];
  /** Max height (px) of the snow layer at the bottom. 0 disables it. */
  maxPileHeight?: number;
}

interface Flake {
  x: number;
  y: number;
  z: number; // depth 0 (far) .. 1 (near)
  r: number;
  vy: number;
  alpha: number;
  phase: number;
  swayFreq: number;
  swayAmp: number;
  flutterFreq: number;
  flutterPhase: number;
  drift: number; // how much the wind affects this flake
  sprite: number; // index into the sprite set
  angle: number;
  spin: number; // rad / s
  tumbleFreq: number;
  tumblePhase: number;
}

interface Sparkle {
  u: number; // normalized 0..1 across width
  depth: number; // 0..1 depth inside snow bank
  speed: number;
  phase: number;
  size: number;
}

const COLUMN_STEP = 4; // px between snow-layer samples
const SPRITE_SIZE = 128;
const CRYSTAL_TYPES = 5;
const DOT_SPRITE = CRYSTAL_TYPES; // tiny far-away flakes are drawn as soft dots
const MIN_CRYSTAL_RADIUS = 2.2; // below this the crystal shape isn't visible anyway

const rand = (a: number, b: number) => a + Math.random() * (b - a);

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

function useDocumentTheme(): 'light' | 'dark' {
  const [mode, setMode] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      setMode(root.classList.contains('dark') ? 'dark' : 'light');
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return mode;
}

/* ------------------------------------------------------------------ */
/*  Snow crystal sprites                                               */
/* ------------------------------------------------------------------ */

type Ctx = CanvasRenderingContext2D;

const line = (g: Ctx, x1: number, y1: number, x2: number, y2: number) => {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
};

/** A side branch leaving point (0, y) on the arm, `len` long, at `ang` from the arm direction */
const branch = (g: Ctx, y: number, len: number, ang: number) => {
  for (const s of [-1, 1]) {
    const dx = Math.sin(ang) * len * s;
    const dy = -Math.cos(ang) * len;
    line(g, 0, y, dx, y + dy);
  }
};

/**
 * Each function draws ONE arm pointing up (-y) from the origin.
 * The sprite builder rotates it 6 times (60deg) so every crystal has the
 * perfect 6-fold symmetry real snowflakes have.
 */
const ARMS: Array<(g: Ctx, L: number) => void> = [
  // 0 - classic dendrite: long arm with 3 pairs of feathery branches
  (g, L) => {
    g.lineWidth = 6;
    line(g, 0, 0, 0, -L);
    const ang = Math.PI / 3;
    for (const t of [0.34, 0.56, 0.76]) {
      const len = (1 - t) * L * 0.62;
      g.lineWidth = 5;
      branch(g, -L * t, len, ang);
    }
    g.lineWidth = 4.5;
    branch(g, -L * 0.93, L * 0.1, ang);
  },

  // 1 - simple star with forked tips
  (g, L) => {
    g.lineWidth = 7;
    line(g, 0, 0, 0, -L);
    g.lineWidth = 6;
    branch(g, -L * 0.5, L * 0.28, Math.PI / 3);
    branch(g, -L * 0.82, L * 0.22, Math.PI / 3.4);
    g.lineWidth = 5;
    line(g, -L * 0.1, -L, L * 0.1, -L);
  },

  // 2 - hexagonal plate with inner ring and spokes
  (g, L) => {
    const R = L * 0.86;
    const r = R * 0.45;
    g.lineWidth = 5;
    line(g, 0, 0, 0, -R);
    const s = Math.sin(Math.PI / 3);
    const c = Math.cos(Math.PI / 3);
    g.lineWidth = 6;
    line(g, 0, -R, R * s, -R * c);
    g.lineWidth = 4.5;
    line(g, 0, -r, r * s, -r * c);
    g.lineWidth = 5;
    line(g, 0, -R, 0, -L);
  },

  // 3 - dense fern: four pairs of strong branches
  (g, L) => {
    g.lineWidth = 7;
    line(g, 0, 0, 0, -L);
    const ang = Math.PI / 3.4;
    const marks: Array<[number, number]> = [
      [0.22, 0.38],
      [0.4, 0.44],
      [0.58, 0.4],
      [0.76, 0.3],
    ];
    g.lineWidth = 5.5;
    for (const [t, k] of marks) branch(g, -L * t, L * k, ang);
    g.lineWidth = 4.5;
    branch(g, -L * 0.96, L * 0.12, ang);
  },

  // 4 - stellar plate: diamond tips + short side branches
  (g, L) => {
    g.lineWidth = 6;
    line(g, 0, 0, 0, -L * 0.7);
    g.lineWidth = 5;
    branch(g, -L * 0.32, L * 0.3, Math.PI / 3);
    const w = L * 0.13;
    g.lineWidth = 5.5;
    g.beginPath();
    g.moveTo(0, -L * 0.62);
    g.lineTo(w, -L * 0.8);
    g.lineTo(0, -L);
    g.lineTo(-w, -L * 0.8);
    g.closePath();
    g.stroke();
  },
];

function makeCrystalSprite(type: number, color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE_SIZE;
  const g = c.getContext('2d')!;
  const h = SPRITE_SIZE / 2;
  const L = h - 6;

  g.translate(h, h);

  const halo = g.createRadialGradient(0, 0, 0, 0, 0, L * 0.55);
  halo.addColorStop(0, color);
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.globalAlpha = 0.22;
  g.fillStyle = halo;
  g.beginPath();
  g.arc(0, 0, L * 0.55, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    ARMS[type](g, L);
    g.restore();
  }

  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const rr = L * 0.14;
    const px = Math.sin(a) * rr;
    const py = -Math.cos(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();

  return c;
}

function makeDotSprite(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'destination-in';
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.9)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function makeSpriteSet(color: string) {
  const set: HTMLCanvasElement[] = [];
  for (let i = 0; i < CRYSTAL_TYPES; i++) set.push(makeCrystalSprite(i, color));
  set.push(makeDotSprite(color));
  return set;
}

/* ------------------------------------------------------------------ */

interface Palette {
  flake: string;
  backDriftTop: string;
  backDriftBottom: string;
  pileTop: string;
  pileMid: string;
  pileBottom: string;
  pileGlow: string;
  pileEdge: string;
  sparkle: string;
}

const PALETTE: Record<'light' | 'dark', Palette> = {
  dark: {
    flake: '#ffffff',
    backDriftTop: 'rgba(215, 232, 248, 0.45)',
    backDriftBottom: 'rgba(165, 192, 220, 0.25)',
    pileTop: '#ffffff',
    pileMid: '#e8f1fa',
    pileBottom: '#b9cee3',
    pileGlow: 'rgba(255,255,255,0.65)',
    pileEdge: 'rgba(255,255,255,0.96)',
    sparkle: 'rgba(255,255,255,0.95)',
  },
  light: {
    flake: '#6fa9da',
    backDriftTop: 'rgba(225, 238, 250, 0.72)',
    backDriftBottom: 'rgba(182, 208, 235, 0.45)',
    pileTop: '#ffffff',
    pileMid: '#edf5fc',
    pileBottom: '#c7dced',
    pileGlow: 'rgba(96,150,205,0.52)',
    pileEdge: 'rgba(255,255,255,1)',
    sparkle: 'rgba(255,255,255,0.95)',
  },
};

function SnowCanvas({
  snowflakeCount,
  radius,
  speed,
  wind,
  maxPileHeight,
}: Required<GlobalSnowfallProps>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const theme = useDocumentTheme();
  const themeRef = useRef<'light' | 'dark'>(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let heights = new Float32Array(0);
    let caps = new Float32Array(0);
    let flakes: Flake[] = [];
    let sparkles: Sparkle[] = [];
    let raf = 0;
    let last = performance.now();
    let time = Math.random() * 100;

    // sprites are rebuilt only when the theme changes
    let spriteTheme: 'light' | 'dark' | null = null;
    let sprites: HTMLCanvasElement[] = [];

    const spawn = (f: Flake | null, initial: boolean): Flake => {
      const z = Math.pow(Math.random(), 1.2);
      const r = radius[0] + (radius[1] - radius[0]) * Math.pow(z, 1.3);
      const speedMul = speed[0] + (speed[1] - speed[0]) * (z * 0.75 + Math.random() * 0.25);
      const nf: Flake = f ?? ({} as Flake);
      nf.z = z;
      nf.r = r;
      nf.x = Math.random() * (W + 80) - 40;
      nf.y = initial ? Math.random() * H : -r * 2 - Math.random() * 60;
      nf.vy = speedMul * 55;
      nf.alpha = 0.42 + z * 0.56;
      nf.phase = Math.random() * Math.PI * 2;
      nf.swayFreq = rand(0.4, 1.4);
      nf.swayAmp = rand(8, 26) * (0.5 + z * 0.8);
      nf.flutterFreq = rand(1.5, 3.5);
      nf.flutterPhase = Math.random() * Math.PI * 2;
      nf.drift = 0.35 + z * 0.9;

      nf.sprite = r < MIN_CRYSTAL_RADIUS ? DOT_SPRITE : Math.floor(Math.random() * CRYSTAL_TYPES);
      nf.angle = Math.random() * Math.PI * 2;
      nf.spin = rand(-0.9, 0.9) * (0.5 + z * 0.7);
      nf.tumbleFreq = rand(0.6, 1.8);
      nf.tumblePhase = Math.random() * Math.PI * 2;
      return nf;
    };

    const rebuildCaps = () => {
      caps = new Float32Array(heights.length);
      for (let i = 0; i < caps.length; i++) {
        const u = i / Math.max(1, caps.length - 1);
        const cornerDrift = 0.72 + 0.32 * Math.pow(Math.abs(u - 0.5) * 2, 1.7);
        const wave =
          0.5 +
          0.26 * Math.sin(i * 0.032 + 1.3) +
          0.14 * Math.sin(i * 0.085 + 4.1) +
          0.07 * Math.sin(i * 0.21 + 0.7) +
          0.03 * Math.sin(i * 0.47 + 2.4);
        caps[i] = maxPileHeight * cornerDrift * (0.42 + 0.58 * wave);
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;

      const cols = Math.ceil(W / COLUMN_STEP) + 1;
      const next = new Float32Array(cols);
      if (heights.length > 1) {
        for (let i = 0; i < cols; i++) {
          const src = (i / (cols - 1)) * (heights.length - 1);
          const a = Math.floor(src);
          const b = Math.min(a + 1, heights.length - 1);
          next[i] = heights[a] + (heights[b] - heights[a]) * (src - a);
        }
      }
      heights = next;
      rebuildCaps();
      for (let i = 0; i < heights.length; i++) heights[i] = Math.min(heights[i], caps[i]);

      if (flakes.length === 0) {
        flakes = Array.from({ length: snowflakeCount }, () => spawn(null, true));
      }
      if (sparkles.length === 0) {
        sparkles = Array.from({ length: 48 }, () => ({
          u: Math.random(),
          depth: rand(0.15, 0.75),
          speed: rand(1.4, 3.6),
          phase: Math.random() * Math.PI * 2,
          size: rand(0.9, 1.9),
        }));
      }
    };

    const settle = (x: number, amount: number) => {
      if (maxPileHeight <= 0) return;
      const c = Math.round(x / COLUMN_STEP);
      const spread = 5;
      let sum = 0;
      for (let k = -spread; k <= spread; k++) sum += Math.exp(-(k * k) / 6.5);
      for (let k = -spread; k <= spread; k++) {
        const i = c + k;
        if (i < 0 || i >= heights.length) continue;
        const w = Math.exp(-(k * k) / 6.5) / sum;
        heights[i] = Math.min(caps[i], heights[i] + amount * w);
      }
    };

    const groundAt = (x: number) => {
      const f = Math.max(0, Math.min(heights.length - 1, x / COLUMN_STEP));
      const a = Math.floor(f);
      const b = Math.min(a + 1, heights.length - 1);
      return heights[a] + (heights[b] - heights[a]) * (f - a);
    };

    const smoothPile = (dt: number) => {
      const k = Math.min(0.45, dt * 5);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < heights.length - 1; i++) {
          const avg = (heights[i - 1] + heights[i + 1]) * 0.5;
          heights[i] += (avg - heights[i]) * k;
        }
      }
      heights[0] = heights[1];
      heights[heights.length - 1] = heights[heights.length - 2];
    };

    const pileGain = () => 6.2 * Math.max(0.5, Math.min(2.5, 1400 / Math.max(W, 1)));

    const drawPile = (p: Palette) => {
      if (maxPileHeight <= 0) return;
      let any = false;
      for (let i = 0; i < heights.length; i++) {
        if (heights[i] > 0.05) {
          any = true;
          break;
        }
      }
      if (!any) return;

      // 1. Soft background drift ridge for 3D depth
      const backPath = new Path2D();
      backPath.moveTo(0, H + 2);
      for (let i = 0; i < heights.length; i++) {
        const driftOffset =
          heights[i] > 0.4 ? Math.max(0, 2.5 + 3 * Math.sin(i * 0.045 + 2.4)) : 0;
        backPath.lineTo(i * COLUMN_STEP, H - heights[i] * 1.15 - driftOffset);
      }
      backPath.lineTo((heights.length - 1) * COLUMN_STEP, H + 2);
      backPath.closePath();

      const backGrad = ctx.createLinearGradient(0, H - maxPileHeight * 1.3, 0, H);
      backGrad.addColorStop(0, p.backDriftTop);
      backGrad.addColorStop(1, p.backDriftBottom);
      ctx.save();
      ctx.fillStyle = backGrad;
      ctx.fill(backPath);
      ctx.restore();

      // 2. Main foreground snow bank with 3-stop subsurface shading
      const path = new Path2D();
      path.moveTo(0, H + 2);
      for (let i = 0; i < heights.length; i++) {
        path.lineTo(i * COLUMN_STEP, H - heights[i]);
      }
      path.lineTo((heights.length - 1) * COLUMN_STEP, H + 2);
      path.closePath();

      const grad = ctx.createLinearGradient(0, H - maxPileHeight, 0, H);
      grad.addColorStop(0, p.pileTop);
      grad.addColorStop(0.55, p.pileMid);
      grad.addColorStop(1, p.pileBottom);

      ctx.save();
      ctx.shadowColor = p.pileGlow;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = -1.5;
      ctx.fillStyle = grad;
      ctx.fill(path);
      ctx.restore();

      // 3. Soft bright rim along the top ridge
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < heights.length; i++) {
        const px = i * COLUMN_STEP;
        const py = H - heights[i] + 0.6;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = p.pileEdge;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // 4. Subtle ice-crystal glints on the accumulated snow
      ctx.save();
      ctx.fillStyle = p.sparkle;
      for (let i = 0; i < sparkles.length; i++) {
        const s = sparkles[i];
        const sx = s.u * W;
        const hHere = groundAt(sx);
        if (hHere < 3) continue;
        const glint = Math.pow(Math.max(0, Math.sin(time * s.speed + s.phase)), 6);
        if (glint < 0.08) continue;
        const sy = H - hHere * s.depth;
        ctx.globalAlpha = glint * 0.85;
        ctx.beginPath();
        ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      time += dt;

      const mode = themeRef.current === 'dark' ? 'dark' : 'light';
      const palette = PALETTE[mode];
      if (spriteTheme !== mode || sprites.length === 0) {
        sprites = makeSpriteSet(palette.flake);
        spriteTheme = mode;
      }

      const windMid = (wind[0] + wind[1]) / 2;
      const windRange = (wind[1] - wind[0]) / 2;
      const gust =
        Math.sin(time * 0.17) * 0.55 +
        Math.sin(time * 0.43 + 1.7) * 0.3 +
        Math.sin(time * 1.1 + 0.4) * 0.15;
      const windNow = (windMid + windRange * gust) * 38;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      if (!reduceMotion) {
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];

          const wobble = 1 + 0.18 * Math.sin(time * 0.9 + f.phase);
          f.y += f.vy * wobble * dt;

          const sway = Math.cos(time * f.swayFreq + f.phase) * f.swayAmp * f.swayFreq;
          const flutter = Math.sin(time * f.flutterFreq + f.flutterPhase) * 6 * f.z;
          f.x += (windNow * f.drift + sway + flutter) * dt;
          f.angle += f.spin * dt;

          if (f.x > W + 50) f.x = -50;
          else if (f.x < -50) f.x = W + 50;

          const ground = H - groundAt(f.x) + f.r * 0.3 + (1 - f.z) * 3;
          if (f.y >= ground) {
            settle(f.x, 2.2 * pileGain() * 0.12 * (0.4 + f.z));
            spawn(f, false);
            continue;
          }

          const isDot = f.sprite === DOT_SPRITE;
          const size = isDot ? f.r * 2.6 : f.r * 2.2;

          const sy = isDot ? 1 : 0.45 + 0.55 * Math.abs(Math.cos(time * f.tumbleFreq + f.tumblePhase));
          const cos = Math.cos(f.angle);
          const sin = Math.sin(f.angle);
          ctx.setTransform(
            dpr * cos,
            dpr * sin,
            -dpr * sin * sy,
            dpr * cos * sy,
            dpr * f.x,
            dpr * f.y,
          );
          ctx.globalAlpha = f.alpha;
          ctx.drawImage(sprites[f.sprite], -size / 2, -size / 2, size, size);
        }
        ctx.globalAlpha = 1;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        smoothPile(dt);
      }

      drawPile(palette);
    };

    resize();
    if (reduceMotion) {
      for (let i = 0; i < heights.length; i++) heights[i] = caps[i] * 0.65;
    }
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [snowflakeCount, radius, speed, wind, maxPileHeight]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
      }}
    />
  );
}

// bigger than a plain dot-based snowfall, so the crystal shapes are clearly visible
const DEFAULT_RADIUS: [number, number] = [1.2, 5.5];
const DEFAULT_SPEED: [number, number] = [0.5, 2.0];
const DEFAULT_WIND: [number, number] = [-0.5, 1.0];

export default function GlobalSnowfall({
  snowflakeCount = 105,
  radius = DEFAULT_RADIUS,
  speed = DEFAULT_SPEED,
  wind = DEFAULT_WIND,
  maxPileHeight = 26,
}: GlobalSnowfallProps) {
  const mounted = useIsClient();

  if (!mounted || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-[41]"
    >
      <SnowCanvas
        snowflakeCount={snowflakeCount}
        radius={radius}
        speed={speed}
        wind={wind}
        maxPileHeight={maxPileHeight}
      />
    </div>,
    document.body,
  );
}
