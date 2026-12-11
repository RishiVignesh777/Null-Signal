import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELTA_BOUNDS,
  INITIAL_STATS,
  MAX_CYCLES,
  TURRET_DELTA_BOUNDS,
  adjustAllocation,
  buildFallbackGenesis,
  computeTurretSwarmDelta,
  getAllocationBudget,
  getStationCondition,
  normalizeAllocation,
  resolveCycle,
  sanitizeGenesisPayload,
} from './rules';

test('allocation budget scales with power and stays bounded [3, 12]', () => {
  assert.equal(getAllocationBudget(0), 3);
  assert.equal(getAllocationBudget(70), 9);
  assert.equal(getAllocationBudget(100), 12);
});

test('normalizeAllocation trims excess allocation to fit budget', () => {
  const normalized = normalizeAllocation(
    { hullRepair: 6, shields: 5, sensors: 4 },
    8,
  );
  assert.equal(
    normalized.hullRepair + normalized.shields + normalized.sensors,
    8,
  );
  assert.equal(normalized.sensors, 0);
});

test('adjustAllocation prevents exceeding available budget', () => {
  const current = { hullRepair: 4, shields: 3, sensors: 1 };
  const next = adjustAllocation(current, 'sensors', 5, 9);
  assert.equal(next.sensors, 2);
  assert.equal(next.hullRepair + next.shields + next.sensors, 9);
});

test('sanitizeGenesisPayload clamps out-of-range deltas and preserves valid output', () => {
  const sanitized = sanitizeGenesisPayload(
    {
      message: 'Power rerouted across outer ring.',
      directiveTag: 'overdrive',
      deltas: { hull: 999, power: -999, swarm: 50 },
    },
    {
      directive: 'Prioritize hull',
      allocation: { hullRepair: 4, shields: 2, sensors: 2 },
      stats: INITIAL_STATS,
      cycle: 1,
    },
  );

  assert.equal(sanitized.fallbackUsed, false);
  assert.equal(sanitized.deltas.hull, DELTA_BOUNDS.hullMax);
  assert.equal(sanitized.deltas.power, DELTA_BOUNDS.powerMin);
  assert.equal(sanitized.deltas.swarm, DELTA_BOUNDS.swarmMax);
  assert.equal(sanitized.directiveTag, 'OVERDRIVE');
});

test('sanitizeGenesisPayload falls back safely on malformed input', () => {
  const sanitized = sanitizeGenesisPayload(
    { message: '', deltas: { hull: 'bad' } },
    {
      directive: 'Analyze the swarm',
      allocation: { hullRepair: 1, shields: 2, sensors: 5 },
      stats: INITIAL_STATS,
      cycle: 2,
    },
  );

  assert.equal(sanitized.fallbackUsed, true);
  assert.ok(sanitized.message.length > 10);
  assert.ok(sanitized.deltas.swarm < 0);
});

test('resolveCycle advances cycle, escalates swarm, and clamps stats 0-100', () => {
  const genesis = buildFallbackGenesis(
    'Prioritize hull',
    { hullRepair: 4, shields: 2, sensors: 2 },
    INITIAL_STATS,
    1,
  );
  const res = resolveCycle(
    INITIAL_STATS,
    1,
    { hullRepair: 4, shields: 2, sensors: 2 },
    genesis,
  );

  assert.equal(res.outcome, 'active');
  assert.equal(res.nextCycle, 2);
  assert.ok(res.nextStats.hull >= 0 && res.nextStats.hull <= 100);
  assert.ok(res.nextStats.power >= 0 && res.nextStats.power <= 100);
  assert.ok(res.nextStats.swarm > INITIAL_STATS.swarm);
});

test('resolveCycle detects win on final cycle survival', () => {
  const res = resolveCycle(
    { hull: 45, power: 50, swarm: 65 },
    MAX_CYCLES,
    { hullRepair: 2, shields: 3, sensors: 1 },
    {
      message: 'Hold position.',
      deltas: { hull: 0, power: 0, swarm: 0 },
      directiveTag: 'HOLD',
      fallbackUsed: false,
    },
  );

  assert.equal(res.outcome, 'won');
  assert.equal(res.lossReason, null);
});

test('resolveCycle detects hull breach and swarm impact losses', () => {
  const hullLoss = resolveCycle(
    { hull: 5, power: 40, swarm: 65 },
    4,
    { hullRepair: 0, shields: 0, sensors: 0 },
    {
      message: 'Critical fracture.',
      deltas: { hull: -10, power: 0, swarm: 0 },
      directiveTag: 'BREACH',
      fallbackUsed: false,
    },
  );
  assert.equal(hullLoss.outcome, 'lost');
  assert.equal(hullLoss.lossReason, 'hull_breach');

  const swarmLoss = resolveCycle(
    { hull: 80, power: 50, swarm: 96 },
    4,
    { hullRepair: 0, shields: 0, sensors: 0 },
    {
      message: 'Impact imminent.',
      deltas: { hull: 0, power: 0, swarm: 6 },
      directiveTag: 'IMPACT',
      fallbackUsed: false,
    },
  );
  assert.equal(swarmLoss.outcome, 'lost');
  assert.equal(swarmLoss.lossReason, 'swarm_impact');
});

test('getStationCondition reports CRITICAL, CAUTION, and NOMINAL accurately', () => {
  assert.equal(getStationCondition({ hull: 85, power: 70, swarm: 18 }), 'NOMINAL');
  assert.equal(getStationCondition({ hull: 50, power: 70, swarm: 18 }), 'CAUTION');
  assert.equal(getStationCondition({ hull: 20, power: 70, swarm: 18 }), 'CRITICAL');
  assert.equal(getStationCondition({ hull: 85, power: 70, swarm: 80 }), 'CRITICAL');
});

test('computeTurretSwarmDelta scales hits/breaches and stays within safe bounds', () => {
  assert.equal(computeTurretSwarmDelta(undefined), 0);
  assert.equal(computeTurretSwarmDelta({ destroyed: 3, breached: 1 }), -1);
  assert.equal(computeTurretSwarmDelta({ destroyed: 1, breached: 3 }), 5);
  assert.equal(
    computeTurretSwarmDelta({ destroyed: 50, breached: 0 }),
    TURRET_DELTA_BOUNDS.swarmMin,
  );
  assert.equal(
    computeTurretSwarmDelta({ destroyed: 0, breached: 50 }),
    TURRET_DELTA_BOUNDS.swarmMax,
  );
});

test('resolveCycle applies turret swarm delta after GENESIS deltas', () => {
  const genesis = {
    message: 'Hold position.',
    deltas: { hull: 0, power: 0, swarm: -1 },
    directiveTag: 'HOLD',
    fallbackUsed: false,
  };
  const base = resolveCycle(
    { hull: 85, power: 70, swarm: 20 },
    1,
    { hullRepair: 3, shields: 3, sensors: 2 },
    genesis,
  );
  const intercepted = resolveCycle(
    { hull: 85, power: 70, swarm: 20 },
    1,
    { hullRepair: 3, shields: 3, sensors: 2 },
    genesis,
    { destroyed: 4, breached: 0 },
  );
  const breached = resolveCycle(
    { hull: 85, power: 70, swarm: 20 },
    1,
    { hullRepair: 3, shields: 3, sensors: 2 },
    genesis,
    { destroyed: 0, breached: 2 },
  );

  assert.equal(intercepted.breakdown.turretSwarmDelta, -4);
  assert.equal(intercepted.nextStats.swarm, base.nextStats.swarm - 4);
  assert.equal(breached.breakdown.turretSwarmDelta, 4);
  assert.equal(breached.nextStats.swarm, base.nextStats.swarm + 4);
  assert.deepEqual(intercepted.breakdown.turretResult, { destroyed: 4, breached: 0 });
});
