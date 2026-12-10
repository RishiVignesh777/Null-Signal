import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  TURRET_CYCLE_DURATION,
  aimTurretAt,
  createTurretSim,
  fireTurret,
  stepTurretSim,
} from '../game/turretSim';
import type { TurretSimState } from '../game/turretSim';

interface TurretPhaseModalProps {
  cycle: number;
  apiReady: boolean;
  onTimerComplete: () => void;
}

export function TurretPhaseModal({
  cycle,
  apiReady,
  onTimerComplete,
}: TurretPhaseModalProps) {
  const [timerExpired, setTimerExpired] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<TurretSimState | null>(null);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const hitsRef = useRef<HTMLSpanElement | null>(null);
  const onTimerCompleteRef = useRef(onTimerComplete);
  onTimerCompleteRef.current = onTimerComplete;

  const apiReadyRef = useRef(apiReady);
  apiReadyRef.current = apiReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initialRect = canvas.getBoundingClientRect();
    const initW = initialRect.width || 560;
    const initH = initialRect.height || 420;
    simRef.current = createTurretSim(initW, initH, Math.random, TURRET_CYCLE_DURATION);

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (simRef.current) {
        simRef.current.width = rect.width;
        simRef.current.height = rect.height;
      }
    };

    syncCanvasSize();
    const observer = new ResizeObserver(syncCanvasSize);
    observer.observe(canvas);

    let rafId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let timerNotified = false;

    const renderFrame = (now: number) => {
      const sim = simRef.current;
      if (!sim) return;

      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      stepTurretSim(sim, rawDt);

      const wallRemaining = Math.max(
        0,
        TURRET_CYCLE_DURATION - (now - startTs) / 1000,
      );
      sim.timeRemaining = wallRemaining;

      if (timerRef.current) {
        timerRef.current.textContent = `${wallRemaining.toFixed(1)}s`;
      }
      if (hitsRef.current) {
        hitsRef.current.textContent = `${sim.destroyedCount}`;
      }

      if (wallRemaining <= 0 && !timerNotified) {
        timerNotified = true;
        setTimerExpired(true);
        onTimerCompleteRef.current();
      }

      const { width, height } = sim;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxRadius = Math.min(width, height) * 0.44;

      // Radar field background
      ctx.fillStyle = '#070c0b';
      ctx.fillRect(0, 0, width, height);

      // Concentric range rings
      for (let r = 1; r <= 4; r++) {
        ctx.beginPath();
        ctx.arc(cx, cy, (maxRadius * r) / 4, 0, Math.PI * 2);
        ctx.strokeStyle =
          r === 4 ? 'rgba(52, 211, 153, 0.28)' : 'rgba(52, 211, 153, 0.13)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Radar crosshair axes
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - maxRadius, cy);
      ctx.lineTo(cx + maxRadius, cy);
      ctx.moveTo(cx, cy - maxRadius);
      ctx.lineTo(cx, cy + maxRadius);
      ctx.stroke();

      // Subtle dashed aim sightline
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(
        cx + Math.cos(sim.turretAngle) * maxRadius,
        cy + Math.sin(sim.turretAngle) * maxRadius,
      );
      ctx.stroke();
      ctx.restore();

      // Debris vector polygons
      for (const d of sim.debris) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rotation);
        ctx.beginPath();
        d.vertices.forEach((v, idx) => {
          const vx = Math.cos(v.angle) * d.radius * v.distRatio;
          const vy = Math.sin(v.angle) * d.radius * v.distRatio;
          if (idx === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Projectiles
      for (const p of sim.projectiles) {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const tx = p.x - (p.vx / speed) * 10;
        const ty = p.y - (p.vy / speed) * 10;

        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#e4f2ed';
        ctx.fill();
      }

      // Hit burst sparks
      for (const b of sim.bursts) {
        const alpha = Math.max(0, b.life / b.maxLife);
        ctx.fillStyle = `rgba(245, 158, 11, ${alpha.toFixed(2)})`;
        ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
      }

      // Center turret mount & rotating barrel
      ctx.save();
      ctx.translate(cx, cy);

      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#0c1412';
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.rotate(sim.turretAngle);
      const recoilOffset = -sim.barrelRecoil;
      ctx.fillStyle = '#e4f2ed';
      ctx.fillRect(6 + recoilOffset, -2.5, 18, 5);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const toCanvasCoords = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    const pos = toCanvasCoords(e);
    if (!sim || !pos) return;
    aimTurretAt(sim, pos.x, pos.y);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    const pos = toCanvasCoords(e);
    if (!sim || !pos) return;
    aimTurretAt(sim, pos.x, pos.y);
    fireTurret(sim);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="turret-phase-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040706]/88 p-4"
    >
      <div className="flex w-full max-w-2xl flex-col border border-[#27443a] bg-[#0c1412]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d322b] px-4 py-3">
          <div>
            <h2
              id="turret-phase-title"
              className="font-display text-sm font-bold tracking-[0.14em] text-[#e4f2ed]"
            >
              CYCLE {String(cycle).padStart(2, '0')} · POINT-DEFENSE WINDOW
            </h2>
            <p
              data-testid="turret-genesis-status"
              className={`text-[11px] font-mono-tech ${
                apiReady ? 'text-[#34d399]' : 'text-[#22d3ee]'
              }`}
            >
              {apiReady
                ? 'GENESIS RESPONSE LOCKED — HOLD PERIMETER'
                : timerExpired
                  ? 'WINDOW COMPLETE — AWAITING GENESIS RESPONSE...'
                  : 'GENESIS SYNTHESIZING DIRECTIVE...'}
            </p>
          </div>

          <div className="flex items-center gap-4 font-mono-tech text-xs">
            <span className="text-[#a8c2b9]">
              HITS{' '}
              <span
                ref={hitsRef}
                data-testid="turret-hits"
                className="font-semibold text-[#34d399]"
              >
                0
              </span>
            </span>

            <span className="text-[#a8c2b9]">
              TIME{' '}
              <span
                ref={timerRef}
                data-testid="turret-timer"
                className="font-semibold text-[#22d3ee]"
              >
                {TURRET_CYCLE_DURATION.toFixed(1)}s
              </span>
            </span>
          </div>
        </div>

        <div className="relative h-[380px] w-full bg-[#070c0b] sm:h-[440px]">
          <canvas
            ref={canvasRef}
            data-testid="turret-canvas"
            aria-label="Active point-defense turret radar viewport"
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            className="h-full w-full block cursor-crosshair touch-none"
          />
        </div>

        <div className="border-t border-[#1d322b] px-4 py-2.5 text-[11px] font-mono-tech text-[#7a978d]">
          Move cursor or drag to aim · Click or tap to fire · Cycle resolves when timer and GENESIS uplink complete
        </div>
      </div>
    </div>
  );
}
