import { useEffect, useRef } from 'react';

interface RadarCanvasProps {
  swarmProximity: number;
  sensorsPower: number;
  shieldsPower: number;
  hullIntegrity: number;
  isProcessing: boolean;
  mode?: 'console' | 'backdrop';
  paused?: boolean;
}

interface DebrisBlip {
  angle: number;
  radialOffset: number;
  speed: number;
  size: number;
  driftPhase: number;
}

function createSwarmBlips(count: number): DebrisBlip[] {
  const blips: DebrisBlip[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic pseudo-random distribution across orbital sectors
    const seedA = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const seedB = Math.sin(i * 78.233 + 4.56) * 19341.123;
    const fracA = seedA - Math.floor(seedA);
    const fracB = seedB - Math.floor(seedB);
    blips.push({
      angle: fracA * Math.PI * 2,
      radialOffset: (fracB - 0.5) * 0.16,
      speed: 0.04 + (i % 5) * 0.015,
      size: 1.8 + (i % 3) * 1.1,
      driftPhase: i * 0.7,
    });
  }
  return blips;
}

const SWARM_BLIPS = createSwarmBlips(36);

export function RadarCanvas({
  swarmProximity,
  sensorsPower,
  shieldsPower,
  hullIntegrity,
  isProcessing,
  mode = 'console',
  paused = false,
}: RadarCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    swarmProximity,
    sensorsPower,
    shieldsPower,
    hullIntegrity,
    isProcessing,
    mode,
    paused,
  });

  stateRef.current = {
    swarmProximity,
    sensorsPower,
    shieldsPower,
    hullIntegrity,
    isProcessing,
    mode,
    paused,
  };

  useEffect(() => {
    if (paused) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let sweepAngle = -Math.PI / 2;
    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const drawFrame = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(rawDt, 0.05);

      if (stateRef.current.paused) {
        return;
      }

      const {
        swarmProximity: swarm,
        sensorsPower: sensors,
        shieldsPower: shields,
        hullIntegrity: hull,
        isProcessing: processing,
        mode: renderMode,
      } = stateRef.current;

      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const cx =
        renderMode === 'backdrop' ? width * 0.68 : width * 0.5;
      const cy = height * 0.5;
      const maxRadius =
        renderMode === 'backdrop'
          ? Math.min(width, height) * 0.44
          : Math.min(width, height) * 0.395;

      if (!prefersReducedMotion) {
        const sweepSpeed = processing ? 2.6 : 1.05;
        sweepAngle = (sweepAngle + dt * sweepSpeed) % (Math.PI * 2);
      }

      // Clear background
      ctx.fillStyle = renderMode === 'backdrop' ? '#060a09' : '#080e0c';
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
            : 'rgba(52, 211, 153, 0.13)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Crosshairs & degree ticks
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

      // Radar sweep wedge
      if (!prefersReducedMotion) {
        const wedgeSpan = 0.55;
        const steps = 14;
        for (let s = 0; s < steps; s++) {
          const a0 = sweepAngle - (wedgeSpan * (s + 1)) / steps;
          const a1 = sweepAngle - (wedgeSpan * s) / steps;
          const alpha = ((steps - s) / steps) * (processing ? 0.24 : 0.15);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxRadius, a0, a1);
          ctx.closePath();
          ctx.fillStyle = processing
            ? `rgba(34, 211, 238, ${alpha.toFixed(3)})`
            : `rgba(52, 211, 153, ${alpha.toFixed(3)})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(sweepAngle) * maxRadius,
          cy + Math.sin(sweepAngle) * maxRadius,
        );
        ctx.strokeStyle = processing
          ? 'rgba(34, 211, 238, 0.85)'
          : 'rgba(52, 211, 153, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Shield perimeter ring around station core
      const shieldRadius = maxRadius * 0.14;
      if (shields > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, shieldRadius, 0, Math.PI * 2);
        const shieldAlpha = Math.min(0.85, 0.22 + shields * 0.075);
        ctx.strokeStyle = `rgba(34, 211, 238, ${shieldAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.5 + Math.min(2.5, shields * 0.25);
        ctx.stroke();
      }

      // Station core diamond at center
      const coreColor =
        hull <= 25 ? '#f43f5e' : hull <= 55 ? '#f59e0b' : '#34d399';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = coreColor;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();

      // Swarm debris blips: radial distance shrinks as swarm proximity approaches 100
      const baseNormalizedDist = Math.max(0.11, 1 - swarm / 106);
      const dangerColor =
        swarm >= 75 ? '#f43f5e' : swarm >= 45 ? '#f59e0b' : '#34d399';

      const timeSec = now * 0.001;
      const visibleCount = Math.min(
        SWARM_BLIPS.length,
        14 + Math.round((swarm / 100) * 22),
      );

      for (let i = 0; i < visibleCount; i++) {
        const blip = SWARM_BLIPS[i];
        const orbitAngle = prefersReducedMotion
          ? blip.angle
          : blip.angle + timeSec * blip.speed * 0.35;
        const jitter = prefersReducedMotion
          ? 0
          : Math.sin(timeSec * 1.4 + blip.driftPhase) * 0.025;
        const normalizedDist = Math.max(
          0.09,
          Math.min(0.95, baseNormalizedDist + blip.radialOffset + jitter),
        );
        const dist = normalizedDist * maxRadius;
        const bx = cx + Math.cos(orbitAngle) * dist;
        const by = cy + Math.sin(orbitAngle) * dist;

        // Calculate proximity to sweep beam for phosphor afterglow
        let angleDiff = (sweepAngle - orbitAngle) % (Math.PI * 2);
        if (angleDiff < 0) angleDiff += Math.PI * 2;
        const glow = prefersReducedMotion
          ? 0.8
          : Math.max(0.28, 1 - angleDiff / (Math.PI * 1.5));

        ctx.fillStyle = dangerColor;
        ctx.globalAlpha = Math.min(0.95, glow);
        ctx.beginPath();
        ctx.arc(bx, by, blip.size, 0, Math.PI * 2);
        ctx.fill();

        // High sensor allocation draws crisp targeting brackets & velocity vectors
        if (sensors >= 3 && i % 3 === 0) {
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx - 5, by - 5, 10, 10);

          if (sensors >= 5) {
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(
              bx - Math.cos(orbitAngle) * 10,
              by - Math.sin(orbitAngle) * 10,
            );
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;

      // Range labels inside console radar
      if (renderMode === 'console') {
        ctx.fillStyle = 'rgba(134, 163, 153, 0.72)';
        ctx.font = '10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('000°', cx, cy - maxRadius - 6);
        ctx.fillText('180°', cx, cy + maxRadius + 13);
        ctx.textAlign = 'left';
        ctx.fillText('090°', cx + maxRadius + 6, cy + 3);
        ctx.textAlign = 'right';
        ctx.fillText('270°', cx - maxRadius - 6, cy + 3);
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    if (!paused) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={mode === 'console' ? 'swarm-radar' : 'backdrop-radar'}
      aria-label={`Orbital debris radar showing swarm proximity at ${swarmProximity} percent`}
      className="h-full w-full block"
    />
  );
}
