export interface VectorVertex {
  angle: number;
  distRatio: number;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface DebrisShape {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  rotSpeed: number;
  vertices: VectorVertex[];
}

export interface HitBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'intercept' | 'breach';
}

export interface RadarRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  kind: 'intercept' | 'breach';
}

export interface TurretOutcome {
  destroyed: number;
  breached: number;
}

export interface TurretSimState {
  width: number;
  height: number;
  turretAngle: number;
  barrelRecoil: number;
  muzzleFlash: number;
  coreFlash: number;
  pointerX: number | null;
  pointerY: number | null;
  projectiles: Projectile[];
  debris: DebrisShape[];
  bursts: HitBurst[];
  ripples: RadarRipple[];
  spawnTimer: number;
  nextDebrisId: number;
  shotsFired: number;
  destroyedCount: number;
  breachedCount: number;
  timeRemaining: number;
}

export const TURRET_CYCLE_DURATION = 7;
export const TURRET_DEMO_DURATION = TURRET_CYCLE_DURATION;
export const PROJECTILE_SPEED = 560;
export const PROJECTILE_RADIUS = 3.5;
export const TURRET_BARREL_LENGTH = 24;
export const CORE_HIT_RADIUS = 18;

export function createTurretSim(
  width: number,
  height: number,
  rng: () => number = Math.random,
  durationSeconds: number = TURRET_CYCLE_DURATION,
): TurretSimState {
  const safeW = Math.max(200, width);
  const safeH = Math.max(200, height);
  const state: TurretSimState = {
    width: safeW,
    height: safeH,
    turretAngle: -Math.PI / 2,
    barrelRecoil: 0,
    muzzleFlash: 0,
    coreFlash: 0,
    pointerX: null,
    pointerY: null,
    projectiles: [],
    debris: [],
    bursts: [],
    ripples: [],
    spawnTimer: 0.35,
    nextDebrisId: 1,
    shotsFired: 0,
    destroyedCount: 0,
    breachedCount: 0,
    timeRemaining: durationSeconds,
  };

  // Seed two immediate incoming contacts so the defense window starts active
  spawnEdgeDebris(state, rng);
  spawnEdgeDebris(state, rng);
  return state;
}

export function getTurretOutcome(state: TurretSimState): TurretOutcome {
  return {
    destroyed: state.destroyedCount,
    breached: state.breachedCount,
  };
}

export function formatInterceptSummary(outcome: TurretOutcome): string {
  const total = outcome.destroyed + outcome.breached;
  return `${outcome.destroyed}/${total} intercepted`;
}

export function aimTurretAt(
  state: TurretSimState,
  targetX: number,
  targetY: number,
): void {
  state.pointerX = targetX;
  state.pointerY = targetY;
  const cx = state.width * 0.5;
  const cy = state.height * 0.5;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (dx === 0 && dy === 0) return;
  state.turretAngle = Math.atan2(dy, dx);
}

export function fireTurret(state: TurretSimState): void {
  const cx = state.width * 0.5;
  const cy = state.height * 0.5;
  const cos = Math.cos(state.turretAngle);
  const sin = Math.sin(state.turretAngle);

  state.projectiles.push({
    x: cx + cos * TURRET_BARREL_LENGTH,
    y: cy + sin * TURRET_BARREL_LENGTH,
    vx: cos * PROJECTILE_SPEED,
    vy: sin * PROJECTILE_SPEED,
    radius: PROJECTILE_RADIUS,
  });
  state.barrelRecoil = 5;
  state.muzzleFlash = 1;
  state.shotsFired += 1;
}

export function spawnEdgeDebris(
  state: TurretSimState,
  rng: () => number = Math.random,
): DebrisShape {
  const w = state.width;
  const h = state.height;
  const margin = 16;
  const edge = Math.floor(rng() * 4);

  let x = 0;
  let y = 0;
  if (edge === 0) {
    // Top edge
    x = rng() * w;
    y = -margin;
  } else if (edge === 1) {
    // Right edge
    x = w + margin;
    y = rng() * h;
  } else if (edge === 2) {
    // Bottom edge
    x = rng() * w;
    y = h + margin;
  } else {
    // Left edge
    x = -margin;
    y = rng() * h;
  }

  const cx = w * 0.5;
  const cy = h * 0.5;
  const dx = cx - x;
  const dy = cy - y;
  const len = Math.hypot(dx, dy) || 1;
  const speed = 55 + rng() * 42;

  const vertexCount = 3 + Math.floor(rng() * 3); // 3 (triangle) to 5 (pentagon)
  const vertices: VectorVertex[] = [];
  for (let i = 0; i < vertexCount; i++) {
    const baseAngle = (i / vertexCount) * Math.PI * 2;
    vertices.push({
      angle: baseAngle + (rng() - 0.5) * 0.35,
      distRatio: 0.72 + rng() * 0.35,
    });
  }

  const debris: DebrisShape = {
    id: state.nextDebrisId++,
    x,
    y,
    vx: (dx / len) * speed,
    vy: (dy / len) * speed,
    radius: 11 + rng() * 8,
    rotation: rng() * Math.PI * 2,
    rotSpeed: (rng() - 0.5) * 2.2,
    vertices,
  };

  state.debris.push(debris);
  return debris;
}

export function stepTurretSim(
  state: TurretSimState,
  rawDt: number,
  rng: () => number = Math.random,
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  state.barrelRecoil = Math.max(0, state.barrelRecoil - dt * 28);
  state.muzzleFlash = Math.max(0, state.muzzleFlash - dt * 11);
  state.coreFlash = Math.max(0, state.coreFlash - dt * 2.8);

  const cx = state.width * 0.5;
  const cy = state.height * 0.5;

  // Advance projectiles and drop off-screen ones
  const activeProjectiles: Projectile[] = [];
  for (const p of state.projectiles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (
      p.x >= -24 &&
      p.x <= state.width + 24 &&
      p.y >= -24 &&
      p.y <= state.height + 24
    ) {
      activeProjectiles.push(p);
    }
  }
  state.projectiles = activeProjectiles;

  // Advance debris straight toward center and count breaches reaching the turret core
  const movingDebris: DebrisShape[] = [];
  for (const d of state.debris) {
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.rotation += d.rotSpeed * dt;
    const distCenter = Math.hypot(d.x - cx, d.y - cy);
    if (distCenter > CORE_HIT_RADIUS) {
      movingDebris.push(d);
    } else {
      state.breachedCount += 1;
      state.coreFlash = 1;
      state.ripples.push({
        x: cx,
        y: cy,
        radius: CORE_HIT_RADIUS,
        maxRadius: 48,
        life: 0.36,
        maxLife: 0.36,
        kind: 'breach',
      });
      for (let k = 0; k < 5; k++) {
        const sparkAngle = rng() * Math.PI * 2;
        const sparkSpeed = 35 + rng() * 75;
        state.bursts.push({
          x: d.x,
          y: d.y,
          vx: Math.cos(sparkAngle) * sparkSpeed,
          vy: Math.sin(sparkAngle) * sparkSpeed,
          life: 0.32,
          maxLife: 0.32,
          kind: 'breach',
        });
      }
    }
  }
  state.debris = movingDebris;

  // Projectile-vs-debris circle collision
  const survivingProjectiles: Projectile[] = [];
  const destroyedIds = new Set<number>();

  for (const p of state.projectiles) {
    let hit = false;
    for (const d of state.debris) {
      if (destroyedIds.has(d.id)) continue;
      const dist = Math.hypot(p.x - d.x, p.y - d.y);
      if (dist <= p.radius + d.radius) {
        destroyedIds.add(d.id);
        hit = true;
        state.destroyedCount += 1;
        state.ripples.push({
          x: d.x,
          y: d.y,
          radius: Math.max(6, d.radius * 0.5),
          maxRadius: d.radius * 2.3,
          life: 0.28,
          maxLife: 0.28,
          kind: 'intercept',
        });
        for (let k = 0; k < 7; k++) {
          const sparkAngle = rng() * Math.PI * 2;
          const sparkSpeed = 40 + rng() * 90;
          state.bursts.push({
            x: d.x,
            y: d.y,
            vx: Math.cos(sparkAngle) * sparkSpeed,
            vy: Math.sin(sparkAngle) * sparkSpeed,
            life: 0.28,
            maxLife: 0.28,
            kind: 'intercept',
          });
        }
        break;
      }
    }
    if (!hit) {
      survivingProjectiles.push(p);
    }
  }

  state.projectiles = survivingProjectiles;
  if (destroyedIds.size > 0) {
    state.debris = state.debris.filter((d) => !destroyedIds.has(d.id));
  }

  // Advance hit burst particles
  const activeBursts: HitBurst[] = [];
  for (const b of state.bursts) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life > 0) {
      activeBursts.push(b);
    }
  }
  state.bursts = activeBursts;

  // Advance expanding radar ripples
  const activeRipples: RadarRipple[] = [];
  for (const r of state.ripples) {
    r.life -= dt;
    if (r.life > 0) {
      const progress = 1 - r.life / r.maxLife;
      r.radius = r.maxRadius * progress;
      activeRipples.push(r);
    }
  }
  state.ripples = activeRipples;

  // Random edge spawn interval
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0 && state.timeRemaining > 0.3) {
    spawnEdgeDebris(state, rng);
    state.spawnTimer = 0.55 + rng() * 0.7;
  }
}
