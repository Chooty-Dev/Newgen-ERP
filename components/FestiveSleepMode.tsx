"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  DEFAULT_SLEEP_SECONDS,
  SLEEP_PREVIEW_EVENT,
  SLEEP_TIMEOUT_EVENT,
  readSleepTimeoutSeconds,
} from "@/lib/sleep-mode";

const emptySubscribe = () => () => { };
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

function subscribeTimeout(cb: () => void) {
  window.addEventListener(SLEEP_TIMEOUT_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SLEEP_TIMEOUT_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function useSleepTimeoutSeconds(): number {
  return useSyncExternalStore(
    subscribeTimeout,
    readSleepTimeoutSeconds,
    () => DEFAULT_SLEEP_SECONDS,
  );
}

type ParticleKind = "sparkle" | "snow" | "sleigh" | "snowball";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
  kind: ParticleKind;
  gravity: number;
}

interface BgFlake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
}

interface Star {
  u: number;
  v: number;
  r: number;
  phase: number;
  speed: number;
}

function playSoftChime(freqs: number[], gainLevel = 0.045) {
  if (typeof window === "undefined") return;
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return;
    const g = globalThis as unknown as { __festiveAudioCtx?: AudioContext };
    const ctx = g.__festiveAudioCtx ?? new AC();
    g.__festiveAudioCtx = ctx;
    if (ctx.state === "suspended") void ctx.resume();

    freqs.forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(gainLevel, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  } catch {
    // Ignore WebAudio restrictions before gesture
  }
}

interface ActiveSleepOverlayProps {
  onWake: () => void;
}

function ActiveSleepOverlay({ onWake }: ActiveSleepOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const santaWrapperRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean; prevX: number; prevY: number }>({
    x: -999,
    y: -999,
    active: false,
    prevX: -999,
    prevY: -999,
  });
  const particlesRef = useRef<Particle[]>([]);
  const santaBoostRef = useRef<number>(0);

  const [treeKick, setTreeKick] = useState(0);
  const [kids1Kick, setKids1Kick] = useState(0);
  const [santaKick, setSantaKick] = useState(0);

  const spawnBurst = useCallback(
    (
      x: number,
      y: number,
      count: number,
      kind: ParticleKind,
      colors: string[],
      speedRange: [number, number] = [60, 220],
    ) => {
      const list = particlesRef.current;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI + Math.random() * Math.PI * 2;
        const sp = speedRange[0] + Math.random() * (speedRange[1] - speedRange[0]);
        list.push({
          x,
          y,
          vx: Math.cos(angle) * sp,
          vy: Math.sin(angle) * sp - (kind === "snowball" ? 130 : 40),
          r: kind === "snowball" ? 4 + Math.random() * 4 : 1.8 + Math.random() * 3,
          life: 0,
          maxLife: kind === "snowball" ? 1.4 + Math.random() * 0.5 : 0.7 + Math.random() * 0.7,
          color: colors[i % colors.length],
          kind,
          gravity: kind === "snowball" ? 360 : kind === "snow" ? 140 : 45,
        });
      }
      if (list.length > 420) {
        list.splice(0, list.length - 420);
      }
    },
    [],
  );

  // Wake on keyboard or scroll/wheel (mouse move stays interactive!)
  useEffect(() => {
    const onKeyDown = () => onWake();
    const onWheel = () => onWake();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onWheel);
    };
  }, [onWake]);

  // Main interactive canvas + Santa flight loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = window.innerWidth;
    let H = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    const stars: Star[] = Array.from({ length: 75 }, () => ({
      u: Math.random(),
      v: 0.03 + Math.random() * 0.55,
      r: 0.7 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2,
      speed: 1.2 + Math.random() * 2.4,
    }));

    const bgFlakes: BgFlake[] = Array.from({ length: 95 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1.2 + Math.random() * 3.2,
      vy: 28 + Math.random() * 58,
      vx: -10 + Math.random() * 28,
      alpha: 0.35 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    }));

    let santaX = -380;
    let last = performance.now();
    let time = 0;
    let sleighEmitAcc = 0;
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      if (santaBoostRef.current > 0) {
        santaBoostRef.current = Math.max(0, santaBoostRef.current - dt);
      }

      // Move Santa & Reindeer smoothly across upper sky
      if (!reduceMotion) {
        const baseSpeed = Math.max(85, W * 0.085);
        const speedMul = santaBoostRef.current > 0 ? 2.15 : 1;
        santaX += baseSpeed * speedMul * dt;
        const santaWidth = W < 640 ? 260 : W < 1024 ? 360 : 440;
        if (santaX > W + 80) {
          santaX = -santaWidth - 60;
        }
        const santaBaseY = Math.max(48, H * 0.11);
        const santaY = santaBaseY + Math.sin(time * 2.4) * 14;
        const santaPitch = Math.cos(time * 2.4) * 3.5 - (santaBoostRef.current > 0 ? 5 : 0);

        if (santaWrapperRef.current) {
          santaWrapperRef.current.style.transform = `translate3d(${santaX}px, ${santaY}px, 0) rotate(${santaPitch}deg)`;
        }

        // Emit golden stardust behind Santa's sleigh
        sleighEmitAcc += (santaBoostRef.current > 0 ? 38 : 16) * dt;
        while (sleighEmitAcc >= 1) {
          sleighEmitAcc -= 1;
          particlesRef.current.push({
            x: santaX + santaWidth * 0.18 + (Math.random() - 0.5) * 20,
            y: santaY + (W < 640 ? 80 : 120) + (Math.random() - 0.5) * 16,
            vx: -30 - Math.random() * 45,
            vy: 12 + (Math.random() - 0.5) * 28,
            r: 1.5 + Math.random() * 2.6,
            life: 0,
            maxLife: 0.75 + Math.random() * 0.5,
            color: Math.random() < 0.65 ? "#FFD76A" : "#FFF3C4",
            kind: "sleigh",
            gravity: 18,
          });
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 1. Twinkling stars
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase));
        ctx.globalAlpha = tw * 0.85;
        ctx.fillStyle = "#FFF9E6";
        ctx.beginPath();
        ctx.arc(s.u * W, s.v * H, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Soft Winter Moon in upper right
      const mx = W * 0.86;
      const my = H * 0.14;
      const mr = W < 640 ? 28 : 40;
      const moonHalo = ctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 4);
      moonHalo.addColorStop(0, "rgba(255, 240, 196, 0.35)");
      moonHalo.addColorStop(1, "rgba(255, 240, 196, 0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = moonHalo;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 4, 0, Math.PI * 2);
      ctx.fill();

      const moonGrad = ctx.createRadialGradient(mx - mr * 0.25, my - mr * 0.25, 2, mx, my, mr);
      moonGrad.addColorStop(0, "#FFFDF2");
      moonGrad.addColorStop(1, "#F6DF9C");
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();

      // 3. Falling snow (reactive to cursor breeze!)
      const ptr = pointerRef.current;
      for (let i = 0; i < bgFlakes.length; i++) {
        const f = bgFlakes[i];
        if (!reduceMotion) {
          f.y += f.vy * dt;
          f.x += (f.vx + Math.sin(time * 1.1 + f.phase) * 18) * dt;

          // Interactive cursor breeze repulsion
          if (ptr.active) {
            const dx = f.x - ptr.x;
            const dy = f.y - ptr.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 4 && distSq < 11000) {
              const dist = Math.sqrt(distSq);
              const force = ((105 - dist) / 105) * 210 * dt;
              f.x += (dx / dist) * force;
              f.y += (dy / dist) * force * 0.6;
            }
          }

          if (f.y > H + 10) {
            f.y = -10;
            f.x = Math.random() * W;
          }
          if (f.x > W + 20) f.x = -20;
          else if (f.x < -20) f.x = W + 20;
        }
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Rolling snowy ground hills across the bottom
      const groundY = H - (W < 640 ? 42 : 56);
      ctx.globalAlpha = 1;
      const backHill = ctx.createLinearGradient(0, groundY - 38, 0, H);
      backHill.addColorStop(0, "rgba(210, 229, 248, 0.88)");
      backHill.addColorStop(1, "rgba(174, 202, 232, 0.95)");
      ctx.fillStyle = backHill;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) {
        const hy =
          groundY - 12 - Math.sin(x * 0.005 + 0.6) * 14 - Math.cos(x * 0.012) * 6;
        ctx.lineTo(x, hy);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      const frontHill = ctx.createLinearGradient(0, groundY - 12, 0, H);
      frontHill.addColorStop(0, "#FFFFFF");
      frontHill.addColorStop(1, "#D5E6F7");
      ctx.fillStyle = frontHill;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) {
        const hy =
          groundY + 6 + Math.sin(x * 0.0065 + 2.1) * 10 + Math.cos(x * 0.015) * 4;
        ctx.lineTo(x, hy);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      // 5. Interactive particles (cursor trail, sleigh dust, snowbursts, flying snowballs)
      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          list.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.vx *= Math.exp(-0.9 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Snowball splash when hitting the snowy ground
        if (p.kind === "snowball" && p.y >= groundY + 4) {
          spawnBurst(p.x, groundY + 2, 8, "snow", ["#FFFFFF", "#DCEEFF"], [35, 110]);
          list.splice(i, 1);
          continue;
        }

        const k = 1 - p.life / p.maxLife;
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (p.kind === "snowball" ? 1 : 0.4 + 0.6 * k), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [spawnBurst]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ptr = pointerRef.current;
    const x = e.clientX;
    const y = e.clientY;
    const dx = ptr.active ? x - ptr.prevX : 0;
    const dy = ptr.active ? y - ptr.prevY : 0;
    const speed = Math.hypot(dx, dy);

    ptr.prevX = x;
    ptr.prevY = y;
    ptr.x = x;
    ptr.y = y;
    ptr.active = true;

    // Leave gentle stardust + snow sparkles along mouse pointer path
    if (speed > 2) {
      const count = speed > 18 ? 3 : 1;
      spawnBurst(
        x,
        y,
        count,
        "sparkle",
        ["#FFFFFF", "#FFE39A", "#A8D8FF"],
        [15, 65],
      );
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.55, ease: "easeOut" }}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
      onDragStart={(e) => e.preventDefault()}
      onClick={(e) => {
        // Clicking open sky wakes back up; clicking interactive characters keeps playing
        if (e.target === e.currentTarget || e.target === canvasRef.current) {
          onWake();
        }
      }}
      className="fixed inset-0 z-[100000] overflow-hidden select-none"
      style={{
        background:
          "radial-gradient(120% 70% at 50% 100%, rgba(28, 58, 94, 0.86) 0%, rgba(11, 23, 46, 0.9) 55%, rgba(6, 13, 28, 0.94) 100%)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
      }}
    >
      {/* Interactive Night Sky, Snow & Sparkle Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full cursor-pointer"
      />

      {/* 1. Flying Santa & Reindeer Sleigh (constant size, no scale wobble) */}
      <div
        ref={santaWrapperRef}
        style={{ willChange: "transform", transform: "translate3d(-500px, 80px, 0)" }}
        className="pointer-events-auto fixed top-0 left-0 z-10 w-[260px] sm:w-[360px] md:w-[440px] cursor-pointer select-none"
        onMouseEnter={() => {
          santaBoostRef.current = 1.8;
          playSoftChime([1047, 1319, 1568], 0.03);
        }}
        onClick={(e) => {
          e.stopPropagation();
          santaBoostRef.current = 2.4;
          setSantaKick((k) => k + 1);
          spawnBurst(
            e.clientX,
            e.clientY + 12,
            26,
            "sleigh",
            ["#FFD76A", "#FF5A5F", "#4ADE80", "#FFFFFF"],
            [70, 260],
          );
          playSoftChime([1047, 1319, 1568, 2093], 0.045);
        }}
      >
        <motion.div
          animate={{
            y: santaKick ? [0, -10, 0] : [0, -4, 0],
          }}
          transition={
            santaKick
              ? { duration: 0.45, ease: "easeOut" }
              : { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
          }
          className="relative"
        >
          <Image
            src="/festive/santa-sleigh.webp"
            alt="Santa Sleigh"
            width={1600}
            height={900}
            priority
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className="w-full h-auto select-none [-webkit-user-drag:none] drop-shadow-[0_12px_24px_rgba(255,215,106,0.28)]"
          />
        </motion.div>
      </div>

      {/* Bottom Interactive Snow-Play Stage */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex items-end justify-between px-0 sm:px-2 pb-2 sm:pb-4">
        {/* 2. Large Swaying & Twinkling Christmas Tree (Bottom Left) */}
        <motion.div
          key={`tree-${treeKick}`}
          className="pointer-events-auto relative w-80 sm:w-[420px] md:w-[520px] lg:w-[620px] -ml-16 sm:-ml-24 md:-ml-28 lg:-ml-36 shrink-0 cursor-pointer origin-bottom"
          animate={
            treeKick > 0
              ? { rotate: [0, -6, 6, -3.5, 2.5, 0], scale: [1, 1.05, 0.98, 1] }
              : { rotate: [-1.6, 1.6, -1.6] }
          }
          transition={
            treeKick > 0
              ? { duration: 0.7, ease: "easeOut" }
              : { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
          }
          whileHover={{ scale: 1.05, rotate: 2 }}
          onMouseEnter={() => {
            playSoftChime([1319, 1568], 0.025);
          }}
          onClick={(e) => {
            e.stopPropagation();
            setTreeKick((k) => k + 1);
            spawnBurst(
              e.clientX,
              e.clientY - 20,
              24,
              "snow",
              ["#FFFFFF", "#FFE39A", "#CFE7FF"],
              [60, 210],
            );
            playSoftChime([1047, 1319, 1568, 2093], 0.04);
          }}
        >
          {/* Twinkling Star & Ornament Glows */}
          <motion.span
            aria-hidden="true"
            animate={{ opacity: [0.45, 1, 0.45], scale: [0.9, 1.25, 0.9] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            className="pointer-events-none absolute top-[6%] left-[47%] -translate-x-1/2 size-10 sm:size-12 rounded-full bg-[#FFD76A]/65 blur-md"
          />
          <motion.span
            aria-hidden="true"
            animate={{ opacity: [0.3, 0.95, 0.3] }}
            transition={{ duration: 1.3, repeat: Infinity, delay: 0.4 }}
            className="pointer-events-none absolute top-[45%] left-[40%] size-6 rounded-full bg-[#FF6B6B]/60 blur-sm"
          />
          <motion.span
            aria-hidden="true"
            animate={{ opacity: [0.3, 0.95, 0.3] }}
            transition={{ duration: 1.5, repeat: Infinity, delay: 0.9 }}
            className="pointer-events-none absolute top-[60%] left-[58%] size-6 rounded-full bg-[#60A5FA]/60 blur-sm"
          />
          <Image
            src="/festive/christmas-tree.webp"
            alt="Christmas Tree"
            width={1600}
            height={900}
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className="w-full h-auto select-none [-webkit-user-drag:none] drop-shadow-[0_12px_24px_rgba(0,0,0,0.38)]"
          />
        </motion.div>

        {/* 3. Kids Dressing Snowman (Bottom Right) */}
        <motion.div
          key={`k1-${kids1Kick}`}
          className="pointer-events-auto relative w-64 sm:w-80 md:w-[400px] lg:w-[460px] -mr-8 sm:-mr-10 md:-mr-12 shrink-0 cursor-pointer origin-bottom"
          animate={
            kids1Kick > 0
              ? { y: [0, -18, 0, -8, 0], rotate: [0, -3, 3, 0] }
              : { rotate: [-1.2, 1.2, -1.2], y: [0, -3, 0] }
          }
          transition={
            kids1Kick > 0
              ? { duration: 0.65, ease: "easeOut" }
              : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
          }
          whileHover={{ scale: 1.06, y: -6 }}
          onClick={(e) => {
            e.stopPropagation();
            setKids1Kick((k) => k + 1);
            spawnBurst(
              e.clientX,
              e.clientY - 15,
              18,
              "snow",
              ["#FFFFFF", "#CFE7FF"],
              [60, 190],
            );
            spawnBurst(e.clientX, e.clientY - 25, 5, "snowball", ["#FFFFFF"], [150, 300]);
            playSoftChime([659, 880, 1047], 0.035);
          }}
        >
          <Image
            src="/festive/kids-snowplay-1.webp"
            alt="Kids building a snowman"
            width={1600}
            height={900}
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className="w-full h-auto select-none [-webkit-user-drag:none] drop-shadow-[0_10px_18px_rgba(0,0,0,0.32)]"
          />
        </motion.div>
      </div>
    </motion.div>
  );
}

export function FestiveSleepMode() {
  const mounted = useIsClient();
  const timeoutSeconds = useSleepTimeoutSeconds();
  const [sleeping, setSleeping] = useState(false);

  useEffect(() => {
    if (!mounted) return;

    const onPreview = () => setSleeping(true);
    window.addEventListener(SLEEP_PREVIEW_EVENT, onPreview);

    if (timeoutSeconds <= 0) {
      return () => {
        window.removeEventListener(SLEEP_PREVIEW_EVENT, onPreview);
      };
    }

    let timer: number | undefined;
    const resetTimer = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      timer = window.setTimeout(() => {
        setSleeping(true);
      }, timeoutSeconds * 1000);
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "wheel",
      "scroll",
      "touchstart",
    ];

    if (!sleeping) {
      resetTimer();
      activityEvents.forEach((ev) =>
        window.addEventListener(ev, resetTimer, { passive: true }),
      );
      document.addEventListener("visibilitychange", resetTimer);
    }

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      activityEvents.forEach((ev) => window.removeEventListener(ev, resetTimer));
      document.removeEventListener("visibilitychange", resetTimer);
      window.removeEventListener(SLEEP_PREVIEW_EVENT, onPreview);
    };
  }, [mounted, timeoutSeconds, sleeping]);

  if (!mounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {sleeping && <ActiveSleepOverlay onWake={() => setSleeping(false)} />}
    </AnimatePresence>,
    document.body,
  );
}
