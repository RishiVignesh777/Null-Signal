import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from 'react';
import {
  CORE_HIT_RADIUS,
  TURRET_BARREL_LENGTH,
  TURRET_CYCLE_DURATION,
  aimTurretAt,
  createTurretSim,
  fireTurret,
  formatInterceptSummary,
  getTurretOutcome,
  stepTurretSim,
} from '../game/turretSim';
import type { TurretOutcome, TurretSimState } from '../game/turretSim';

export interface TurretPhaseSummary {
  outcome: TurretOutcome;
  swarmDelta: number;
}

interface TurretPhaseModalProps {
  cycle: number;
  apiReady: boolean;
  shieldsPower: number;
  sensorsPower: number;
  hullIntegrity: number;
  outcomeRef: MutableRefObject<TurretOutcome>;
  summary: TurretPhaseSummary | null;
  onTimerComplete: () => void;
}

function formatBearing(angleRad: number): string {
  const deg = Math.round(((angleRad * 180) / Math.PI + 90 + 360) % 360) % 360;
  return `${String(deg).padStart(3, '0')}°`;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  halfSize: number,
  arm: number,
  color: string,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x - halfSize, y - halfSize + arm);
  ctx.lineTo(x - halfSize, y - halfSize);
  ctx.lineTo(x - halfSize + arm, y - halfSize);
  // Top-right
  ctx.moveTo(x + halfSize - arm, y - halfSize);
  ctx.lineTo(x + halfSize, y - halfSize);
  ctx.lineTo(x + halfSize, y - halfSize + arm);
  // Bottom-right
  ctx.moveTo(x + halfSize, y + halfSize - arm);
  ctx.lineTo(x + halfSize, y + halfSize);
  ctx.lineTo(x + halfSize - arm, y + halfSize);
  // Bottom-left
  ctx.moveTo(x - halfSize + arm, y + halfSize);
  ctx.lineTo(x - halfSize, y + halfSize);
  ctx.lineTo(x - halfSize, y + halfSize - arm);
  ctx.stroke();
}

export function TurretPhaseModal({
  cycle,
  apiReady,
  shieldsPower,
  sensorsPower,
  hullIntegrity,
  outcomeRef,
  summary,
  onTimerComplete,
}: TurretPhaseModalProps) {
  const [timerExpired, setTimerExpired] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<TurretSimState | null>(null);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const hitsRef = useRef<HTMLSpanElement | null>(null);
  const breachedRef = useRef<HTMLSpanElement | null>(null);
  const bearingRef = useRef<HTMLSpanElement | null>(null);

  const onTimerCompleteRef = useRef(onTimerComplete);
  onTimerCompleteRef.current = onTimerComplete;

  const livePropsRef = useRef({
    apiReady,
    shieldsPower,
    sensorsPower,
    hullIntegrity,
    frozen: summary !== null,
  });
  livePropsRef.current = {
    apiReady,
    shieldsPower,
    sensorsPower,
    hullIntegrity,
    frozen: summary !== null,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const initialRect = canvas.getBoundingClientRect();
    const initW = initialRect.width || 560;
    const initH = initialRect.height || 420;
    const initialSim = createTurretSim(
      initW,
      initH,
      Math.random,
      TURRET_CYCLE_DURATION,
    );
    simRef.current = initialSim;
    outcomeRef.current = getTurretOutcome(initialSim);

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
    let sweepAngle = -Math.PI / 2;
    let timerNotified = false;

    const renderFrame = (now: number) => {
      const sim = simRef.current;
      if (!sim) return;

      const {
        apiReady: isApiReady,
        shieldsPower: shields,
        sensorsPower: sensors,
        hullIntegrity: hull,
        frozen,
      } = livePropsRef.current;

      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const clampedDt = Math.min(Math.max(rawDt, 0), 0.05);

      if (!frozen) {
        stepTurretSim(sim, rawDt);
        outcomeRef.current = getTurretOutcome(sim);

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
        if (breachedRef.current) {
          breachedRef.current.textContent = `${sim.breachedCount}`;
        }
        if (bearingRef.current) {
          bearingRef.current.textContent = formatBearing(sim.turretAngle);
        }

        if (wallRemaining <= 0 && !timerNotified) {
          timerNotified = true;
          setTimerExpired(true);
          onTimerCompleteRef.current();
        }
      }

      if (!prefersReducedMotion && !frozen) {
        const sweepSpeed = isApiReady ? 1.15 : 2.35;
        sweepAngle = (sweepAngle + clampedDt * sweepSpeed) % (Math.PI * 2);
      }

      const { width, height } = sim;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxRadius = Math.min(width, height) * 0.395;

      // Radar oscilloscope surface (matches RadarCanvas)
      ctx.fillStyle = '#080e0c';
      ctx.fillRect(0, 0, width, height);

      // Concentric range rings
      const rings = 4;
      for (let r = 1; r <= rings; r++) {
        const radius = (maxRadius * r) / rings;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          r === rings
            ? 'rgba(52, 211, 153, 0.28)'
            : r === 1
              ? 'rgba(244, 63, 94, 0.16)'
              : 'rgba(52, 211, 153, 0.13)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Outer bezel degree ticks every 15 degrees
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const inner = deg % 45 === 0 ? maxRadius - 6 : maxRadius - 3;
        ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
        ctx.lineTo(cx + Math.cos(rad) * maxRadius, cy + Math.sin(rad) * maxRadius);
      }
      ctx.stroke();

      // Orthogonal crosshair axes
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - maxRadius, cy);
      ctx.lineTo(cx + maxRadius, cy);
      ctx.moveTo(cx, cy - maxRadius);
      ctx.lineTo(cx, cy + maxRadius);
      ctx.stroke();

      // Diagonal sector hairlines
      const diag = maxRadius * Math.SQRT1_2;
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.06)';
      ctx.beginPath();
      ctx.moveTo(cx - diag, cy - diag);
      ctx.lineTo(cx + diag, cy + diag);
      ctx.moveTo(cx + diag, cy - diag);
      ctx.lineTo(cx - diag, cy + diag);
      ctx.stroke();

      // Phosphor sweep wedge (cyan while GENESIS synthesizes, emerald once locked)
      if (!prefersReducedMotion) {
        const wedgeSpan = 0.5;
        const steps = 12;
        for (let s = 0; s < steps; s++) {
          const a0 = sweepAngle - (wedgeSpan * (s + 1)) / steps;
          const a1 = sweepAngle - (wedgeSpan * s) / steps;
          const alpha = ((steps - s) / steps) * (isApiReady ? 0.1 : 0.16);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxRadius, a0, a1);
          ctx.closePath();
          ctx.fillStyle = isApiReady
            ? `rgba(52, 211, 153, ${alpha.toFixed(3)})`
            : `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(sweepAngle) * maxRadius,
          cy + Math.sin(sweepAngle) * maxRadius,
        );
        ctx.strokeStyle = isApiReady
          ? 'rgba(52, 211, 153, 0.48)'
          : 'rgba(34, 211, 238, 0.58)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Dashed firing axis sightline
      const aimCos = Math.cos(sim.turretAngle);
      const aimSin = Math.sin(sim.turretAngle);
      ctx.save();
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + aimCos * (CORE_HIT_RADIUS + 4), cy + aimSin * (CORE_HIT_RADIUS + 4));
      ctx.lineTo(cx + aimCos * maxRadius, cy + aimSin * maxRadius);
      ctx.stroke();
      ctx.restore();

      // Cardinal degree labels matching RadarCanvas
      ctx.fillStyle = 'rgba(134, 163, 153, 0.72)';
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('000°', cx, cy - maxRadius - 7);
      ctx.fillText('180°', cx, cy + maxRadius + 14);
      ctx.textAlign = 'left';
      ctx.fillText('090°', cx + maxRadius + 7, cy + 3);
      ctx.textAlign = 'right';
      ctx.fillText('270°', cx - maxRadius - 7, cy + 3);

      // Station shield perimeter arc synced to console power allocation
      if (shields > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, CORE_HIT_RADIUS + 6, 0, Math.PI * 2);
        const shieldAlpha = Math.min(0.8, 0.22 + shields * 0.07);
        ctx.strokeStyle =
          sim.coreFlash > 0.1
            ? `rgba(244, 63, 94, ${(0.4 + sim.coreFlash * 0.55).toFixed(2)})`
            : `rgba(34, 211, 238, ${shieldAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.25 + Math.min(1.5, shields * 0.18);
        ctx.stroke();
      }

      // Expanding intercept / breach radar ripples
      for (const r of sim.ripples) {
        const alpha = Math.max(0, (r.life / r.maxLife) * 0.72);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          r.kind === 'breach'
            ? `rgba(244, 63, 94, ${alpha.toFixed(2)})`
            : `rgba(52, 211, 153, ${alpha.toFixed(2)})`;
        ctx.lineWidth = r.kind === 'breach' ? 1.5 : 1;
        ctx.stroke();
      }

      // Incoming debris contacts in radar wireframe vector style
      for (const d of sim.debris) {
        const distFromCore = Math.hypot(d.x - cx, d.y - cy);
        const proximityRatio = distFromCore / maxRadius;
        const strokeColor =
          proximityRatio < 0.42
            ? '#f43f5e'
            : proximityRatio < 0.78
              ? '#f59e0b'
              : '#34d399';
        const fillColor =
          proximityRatio < 0.42
            ? 'rgba(244, 63, 94, 0.12)'
            : proximityRatio < 0.78
              ? 'rgba(245, 158, 11, 0.10)'
              : 'rgba(52, 211, 153, 0.08)';

        // Subtle trailing drift vector tail
        const spd = Math.hypot(d.vx, d.vy) || 1;
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = strokeColor;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - (d.vx / spd) * 18, d.y - (d.vy / spd) * 18);
        ctx.stroke();
        ctx.restore();

        // Wireframe debris polygon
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
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();

        // Center radar echo pip
        ctx.fillStyle = strokeColor;
        ctx.fillRect(d.x - 1, d.y - 1, 2, 2);

        // Sensor lock corner brackets (when sensors >= 3 or near firing line)
        const angleToDebris = Math.atan2(d.y - cy, d.x - cx);
        let bearingDelta = Math.abs(angleToDebris - sim.turretAngle);
        if (bearingDelta > Math.PI) bearingDelta = Math.PI * 2 - bearingDelta;
        if (sensors >= 3 || bearingDelta < 0.16) {
          drawCornerBrackets(
            ctx,
            d.x,
            d.y,
            d.radius + 4,
            4,
            bearingDelta < 0.16
              ? 'rgba(52, 211, 153, 0.78)'
              : 'rgba(34, 211, 238, 0.45)',
          );
        }
      }

      // Phosphor tracer projectiles
      for (const p of sim.projectiles) {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const ux = p.vx / speed;
        const uy = p.vy / speed;
        const tailLen = 16;

        ctx.beginPath();
        ctx.moveTo(p.x - ux * tailLen, p.y - uy * tailLen);
        ctx.lineTo(p.x - ux * 5, p.y - uy * 5);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(p.x - ux * 5, p.y - uy * 5);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = '#a7f3d0';
        ctx.lineWidth = 1.75;
        ctx.stroke();

        // Tiny diamond tracer head matching station diamond motif
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(uy, ux) + Math.PI / 4);
        ctx.fillStyle = '#e4f2ed';
        ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
        ctx.restore();
      }

      // Fragment burst vector ticks
      for (const b of sim.bursts) {
        const alpha = Math.max(0, b.life / b.maxLife);
        const speed = Math.hypot(b.vx, b.vy) || 1;
        const ux = b.vx / speed;
        const uy = b.vy / speed;
        ctx.strokeStyle =
          b.kind === 'breach'
            ? `rgba(244, 63, 94, ${alpha.toFixed(2)})`
            : `rgba(52, 211, 153, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - ux * 5, b.y - uy * 5);
        ctx.stroke();
      }

      // Center radar turret assembly integrated with station core diamond
      ctx.save();
      ctx.translate(cx, cy);

      // Core breach halo fill
      if (sim.coreFlash > 0.02) {
        ctx.beginPath();
        ctx.arc(0, 0, CORE_HIT_RADIUS + 4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(244, 63, 94, ${(sim.coreFlash * 0.28).toFixed(2)})`;
        ctx.fill();
      }

      // Outer collar housing
      ctx.beginPath();
      ctx.arc(0, 0, CORE_HIT_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#080e0c';
      ctx.fill();
      ctx.strokeStyle = sim.coreFlash > 0.15 ? '#f43f5e' : 'rgba(52, 211, 153, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Subtle segmented inner collar ring
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Rotating twin-rail phosphor barrel & bearing arc
      ctx.save();
      ctx.rotate(sim.turretAngle);
      const recoil = -sim.barrelRecoil;

      ctx.beginPath();
      ctx.arc(0, 0, CORE_HIT_RADIUS + 1.5, -0.42, 0.42);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Twin hairline rail barrels
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(7 + recoil, -2.6);
      ctx.lineTo(TURRET_BARREL_LENGTH + recoil, -2.0);
      ctx.moveTo(7 + recoil, 2.6);
      ctx.lineTo(TURRET_BARREL_LENGTH + recoil, 2.0);
      ctx.stroke();

      // Center phosphor discharge guide
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(8 + recoil, 0);
      ctx.lineTo(TURRET_BARREL_LENGTH - 3 + recoil, 0);
      ctx.stroke();

      // Crisp muzzle flash crossbar on fire
      if (sim.muzzleFlash > 0.05) {
        const fx = TURRET_BARREL_LENGTH + 2 + recoil;
        const span = 5 * sim.muzzleFlash;
        ctx.strokeStyle = `rgba(167, 243, 208, ${sim.muzzleFlash.toFixed(2)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(fx, -span);
        ctx.lineTo(fx, span);
        ctx.moveTo(fx - 2, 0);
        ctx.lineTo(fx + span * 1.4, 0);
        ctx.stroke();
      }
      ctx.restore();

      // Station core diamond matching RadarCanvas
      const coreColor =
        sim.coreFlash > 0.2
          ? '#f43f5e'
          : hull <= 25
            ? '#f43f5e'
            : hull <= 55
              ? '#f59e0b'
              : '#34d399';
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = coreColor;
      ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
      ctx.restore();

      // Fine phosphor reticle at active cursor / touch coordinate
      if (sim.pointerX !== null && sim.pointerY !== null && !frozen) {
        drawCornerBrackets(
          ctx,
          sim.pointerX,
          sim.pointerY,
          7,
          3,
          'rgba(167, 243, 208, 0.72)',
        );
        ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.fillRect(sim.pointerX - 1, sim.pointerY - 1, 2, 2);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [outcomeRef]);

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
    if (summary !== null) return;
    const sim = simRef.current;
    const pos = toCanvasCoords(e);
    if (!sim || !pos) return;
    aimTurretAt(sim, pos.x, pos.y);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (summary !== null) return;
    const sim = simRef.current;
    const pos = toCanvasCoords(e);
    if (!sim || !pos) return;
    aimTurretAt(sim, pos.x, pos.y);
    fireTurret(sim);
  };

  const summaryDeltaColor =
    summary && summary.swarmDelta < 0
      ? 'text-[#34d399]'
      : summary && summary.swarmDelta > 0
        ? 'text-[#f43f5e]'
        : 'text-[#cfe3dc]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="turret-phase-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040706]/86 p-4"
    >
      <div className="flex w-full max-w-2xl flex-col border border-[#1d322b] bg-[#0c1412]">
        {/* Header aligned with ORION-9 panel chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#182924] px-4 py-2.5">
          <div>
            <h2
              id="turret-phase-title"
              className="font-display text-xs font-semibold tracking-[0.16em] text-[#e4f2ed]"
            >
              CYCLE {String(cycle).padStart(2, '0')} · MANUAL POINT-DEFENSE
            </h2>
            <p
              data-testid="turret-genesis-status"
              className={`mt-0.5 text-[11px] font-mono-tech ${
                summary || apiReady ? 'text-[#34d399]' : 'text-[#22d3ee]'
              }`}
            >
              {summary
                ? 'INTERCEPT TELEMETRY LOGGED — SYNCING GENESIS'
                : apiReady
                  ? 'GENESIS RESPONSE LOCKED — HOLD PERIMETER'
                  : timerExpired
                    ? 'WINDOW COMPLETE — AWAITING GENESIS RESPONSE...'
                    : 'GENESIS SYNTHESIZING DIRECTIVE...'}
            </p>
          </div>

          <div className="flex items-center gap-3.5 font-mono-tech text-[11px] sm:text-xs">
            <span className="text-[#86a399]">
              INT{' '}
              <span
                ref={hitsRef}
                data-testid="turret-hits"
                className="font-semibold text-[#34d399]"
              >
                0
              </span>
            </span>
            <span aria-hidden="true" className="text-[#233a32]">
              /
            </span>
            <span className="text-[#86a399]">
              MISS{' '}
              <span
                ref={breachedRef}
                data-testid="turret-breached"
                className="font-semibold text-[#f43f5e]"
              >
                0
              </span>
            </span>
            <span aria-hidden="true" className="text-[#233a32]">
              /
            </span>
            <span className="text-[#86a399]">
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

        {/* Radar viewport */}
        <div className="relative h-[380px] w-full bg-[#080e0c] sm:h-[440px]">
          <canvas
            ref={canvasRef}
            data-testid="turret-canvas"
            aria-label="Active point-defense turret radar viewport"
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            className="h-full w-full block cursor-crosshair touch-none"
          />

          {/* Subtle corner registration hairlines */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 border-t border-l border-[#34d399]/40" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 border-t border-r border-[#34d399]/40" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-[#34d399]/40" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-[#34d399]/40" />

          {/* Telemetry footer inside scope matching RadarCanvas */}
          <div className="pointer-events-none absolute bottom-2.5 left-4 right-4 flex items-center justify-between text-[11px] font-mono-tech text-[#7a978d]">
            <span>SHIELD ARC: {shieldsPower}</span>
            <span>
              AZM <span ref={bearingRef} className="text-[#a8c2b9]">000°</span>
            </span>
            <span>SENSOR LOCK: {sensorsPower}</span>
          </div>

          {/* Brief intercept summary shown right before GENESIS's response posts */}
          {summary && (
            <div
              data-testid="turret-summary-banner"
              className="absolute inset-0 flex items-center justify-center bg-[#060a09]/82 p-6"
            >
              <div className="w-full max-w-sm border border-[#27443a] bg-[#0c1412] px-6 py-5 text-center">
                <p className="text-[11px] font-mono-tech tracking-[0.18em] text-[#86a399]">
                  POINT-DEFENSE REPORT
                </p>
                <p
                  data-testid="turret-summary-ratio"
                  className="mt-2 font-display text-2xl font-bold tracking-wide text-[#e4f2ed] uppercase"
                >
                  {formatInterceptSummary(summary.outcome)}
                </p>
                <p className="mt-2 font-mono-tech text-xs text-[#86a399]">
                  {summary.outcome.destroyed} destroyed · {summary.outcome.breached} reached core
                </p>
                <p
                  data-testid="turret-summary-delta"
                  className={`mt-3 border-t border-[#182924] pt-2.5 font-mono-tech text-xs font-semibold ${summaryDeltaColor}`}
                >
                  SWARM PROXIMITY {formatSigned(summary.swarmDelta)}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Single-line hint strip */}
        <div className="border-t border-[#182924] px-4 py-2 text-[11px] font-mono-tech text-[#6c877e]">
          Move or drag to aim · Click or tap to fire · Resolves on timer and uplink
        </div>
      </div>
    </div>
  );
}
