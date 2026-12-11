import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORE_HIT_RADIUS,
  TURRET_CYCLE_DURATION,
  aimTurretAt,
  createTurretSim,
  fireTurret,
  formatInterceptSummary,
  getTurretOutcome,
  spawnEdgeDebris,
  stepTurretSim,
} from './turretSim';

test('createTurretSim initializes 7-second cycle window and initial edge debris', () => {
  const sim = createTurretSim(600, 400, () => 0.25);
  assert.equal(sim.timeRemaining, TURRET_CYCLE_DURATION);
  assert.equal(sim.timeRemaining, 7);
  assert.equal(sim.debris.length, 2);
  assert.equal(sim.destroyedCount, 0);
});

test('aimTurretAt rotates turret to face target point', () => {
  const sim = createTurretSim(600, 400, () => 0.5);
  aimTurretAt(sim, 500, 200); // directly right of center (300, 200)
  assert.ok(Math.abs(sim.turretAngle - 0) < 1e-6);

  aimTurretAt(sim, 300, 400); // directly below center
  assert.ok(Math.abs(sim.turretAngle - Math.PI / 2) < 1e-6);
});

test('fireTurret spawns a projectile moving in the aimed direction', () => {
  const sim = createTurretSim(600, 400, () => 0.5);
  aimTurretAt(sim, 500, 200);
  fireTurret(sim);

  assert.equal(sim.shotsFired, 1);
  assert.equal(sim.projectiles.length, 1);
  assert.ok(sim.projectiles[0].vx > 0);
  assert.ok(Math.abs(sim.projectiles[0].vy) < 1e-6);
});

test('spawnEdgeDebris spawns at viewport edge drifting straight toward center', () => {
  const sim = createTurretSim(600, 400, () => 0.1);
  sim.debris = [];
  const d = spawnEdgeDebris(sim, () => 0.1); // edge 0 (top edge)
  assert.ok(d.y < 0);
  const cx = sim.width * 0.5;
  const cy = sim.height * 0.5;
  // Cross product of (center - pos) and velocity should be ~0 (collinear)
  const cross = (cx - d.x) * d.vy - (cy - d.y) * d.vx;
  assert.ok(Math.abs(cross) < 1e-6);
  // Dot product positive (moving toward center, not away)
  const dot = (cx - d.x) * d.vx + (cy - d.y) * d.vy;
  assert.ok(dot > 0);
});

test('projectile-vs-debris collision destroys debris and increments count', () => {
  const sim = createTurretSim(600, 400, () => 0.5);
  sim.debris = [
    {
      id: 99,
      x: 340,
      y: 200,
      vx: -40,
      vy: 0,
      radius: 14,
      rotation: 0,
      rotSpeed: 0,
      vertices: [
        { angle: 0, distRatio: 1 },
        { angle: 2.1, distRatio: 1 },
        { angle: 4.2, distRatio: 1 },
      ],
    },
  ];
  aimTurretAt(sim, 400, 200);
  fireTurret(sim);

  // Advance simulation slightly so projectile hits debris at x=340
  for (let i = 0; i < 4; i++) {
    stepTurretSim(sim, 0.016, () => 0.5);
  }

  assert.equal(sim.destroyedCount, 1);
  assert.equal(sim.debris.length, 0);
  assert.equal(sim.projectiles.length, 0);
  assert.ok(sim.bursts.length > 0);
});

test('debris reaching center core increments breachedCount and triggers flash/ripple', () => {
  const sim = createTurretSim(600, 400, () => 0.5);
  sim.debris = [
    {
      id: 77,
      x: 300 + CORE_HIT_RADIUS - 2,
      y: 200,
      vx: -50,
      vy: 0,
      radius: 12,
      rotation: 0,
      rotSpeed: 0,
      vertices: [
        { angle: 0, distRatio: 1 },
        { angle: 2.1, distRatio: 1 },
        { angle: 4.2, distRatio: 1 },
      ],
    },
  ];
  stepTurretSim(sim, 0.016, () => 0.5);
  assert.equal(sim.debris.length, 0);
  assert.equal(sim.breachedCount, 1);
  assert.equal(sim.coreFlash, 1);
  assert.ok(sim.ripples.some((r) => r.kind === 'breach'));
  assert.deepEqual(getTurretOutcome(sim), { destroyed: 0, breached: 1 });
});

test('formatInterceptSummary formats destroyed vs total resolved contacts', () => {
  assert.equal(formatInterceptSummary({ destroyed: 3, breached: 1 }), '3/4 intercepted');
  assert.equal(formatInterceptSummary({ destroyed: 0, breached: 0 }), '0/0 intercepted');
});
