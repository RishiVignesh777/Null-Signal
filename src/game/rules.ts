export type GamePhase = 'title' | 'playing' | 'gameover';
export type GameOutcome = 'active' | 'won' | 'lost';
export type LossReason = 'hull_breach' | 'swarm_impact' | null;
export type StationCondition = 'NOMINAL' | 'CAUTION' | 'CRITICAL';

export interface StationStats {
  hull: number;
  power: number;
  swarm: number;
}

export interface PowerAllocation {
  hullRepair: number;
  shields: number;
  sensors: number;
}

export interface GenesisDeltas {
  hull: number;
  power: number;
  swarm: number;
}

export interface GenesisOutput {
  message: string;
  deltas: GenesisDeltas;
  directiveTag: string;
  fallbackUsed: boolean;
}

export interface TurretResult {
  destroyed: number;
  breached: number;
}

export interface CycleBreakdown {
  hullRepairGain: number;
  swarmAbrasion: number;
  powerFlow: number;
  swarmAdvance: number;
  genesisDeltas: GenesisDeltas;
  turretResult: TurretResult;
  turretSwarmDelta: number;
}

export interface CycleResolution {
  nextStats: StationStats;
  nextCycle: number;
  outcome: GameOutcome;
  lossReason: LossReason;
  breakdown: CycleBreakdown;
}

export interface PresetDirective {
  id: string;
  label: string;
  command: string;
  hint: string;
}

export const MAX_CYCLES = 12;

export const INITIAL_STATS: StationStats = {
  hull: 85,
  power: 70,
  swarm: 18,
};

export const INITIAL_ALLOCATION: PowerAllocation = {
  hullRepair: 3,
  shields: 3,
  sensors: 2,
};

export const DELTA_BOUNDS = {
  hullMin: -12,
  hullMax: 14,
  powerMin: -14,
  powerMax: 14,
  swarmMin: -8,
  swarmMax: 8,
} as const;

export const PRESET_DIRECTIVES: PresetDirective[] = [
  {
    id: 'prioritize-hull',
    label: 'Prioritize hull',
    command: 'Prioritize hull integrity. Seal micro-fractures and reinforce load-bearing ribs.',
    hint: 'Favors hull recovery',
  },
  {
    id: 'analyze-swarm',
    label: 'Analyze the swarm',
    command: 'Analyze the debris swarm vector and compute cold-gas thruster micro-evasion.',
    hint: 'Slows swarm approach',
  },
  {
    id: 'reroute-shields',
    label: 'Reroute everything to shields',
    command: 'Reroute reserve capacity to perimeter deflectors and brace for debris shear.',
    hint: 'Reduces hull abrasion',
  },
  {
    id: 'stabilize-reactor',
    label: 'Stabilize reactor',
    command: 'Vent thermal slag from secondary conduits and reclaim auxiliary reactor charge.',
    hint: 'Recovers power reserves',
  },
];

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

export function getAllocationBudget(power: number): number {
  return clampInt(Math.round(power / 8), 3, 12);
}

export function getTotalAllocated(allocation: PowerAllocation): number {
  return allocation.hullRepair + allocation.shields + allocation.sensors;
}

export function normalizeAllocation(
  allocation: PowerAllocation,
  budget: number,
): PowerAllocation {
  const safeBudget = clampInt(budget, 0, 12);
  let hullRepair = clampInt(allocation.hullRepair, 0, safeBudget);
  let shields = clampInt(allocation.shields, 0, safeBudget);
  let sensors = clampInt(allocation.sensors, 0, safeBudget);

  let excess = hullRepair + shields + sensors - safeBudget;
  if (excess > 0) {
    const trimSensors = Math.min(sensors, excess);
    sensors -= trimSensors;
    excess -= trimSensors;
  }
  if (excess > 0) {
    const trimShields = Math.min(shields, excess);
    shields -= trimShields;
    excess -= trimShields;
  }
  if (excess > 0) {
    const trimHull = Math.min(hullRepair, excess);
    hullRepair -= trimHull;
  }

  return { hullRepair, shields, sensors };
}

export function adjustAllocation(
  current: PowerAllocation,
  system: keyof PowerAllocation,
  requestedValue: number,
  budget: number,
): PowerAllocation {
  const safeBudget = clampInt(budget, 0, 12);
  const normalized = normalizeAllocation(current, safeBudget);
  const otherTotal =
    getTotalAllocated(normalized) - normalized[system];
  const maxForSystem = Math.max(0, safeBudget - otherTotal);
  return {
    ...normalized,
    [system]: clampInt(requestedValue, 0, maxForSystem),
  };
}

export function buildFallbackGenesis(
  directive: string,
  allocation: PowerAllocation,
  stats: StationStats,
  cycle: number,
): GenesisOutput {
  const lower = directive.toLowerCase();
  let hull = 0;
  let power = 0;
  let swarm = 0;
  let directiveTag = 'HEURISTIC FALLBACK';
  let message =
    'Primary uplink static obscures the outer ring. I have executed baseline conduit balancing while the debris field tightens.';

  if (lower.includes('hull') || lower.includes('repair') || lower.includes('seal')) {
    hull = 4 + Math.min(4, Math.floor(allocation.hullRepair / 2));
    power = -3;
    directiveTag = 'BULKHEAD WELD';
    message =
      'Micro-welders routed across Deck 4 trusses. Fractures sealed, though core draw remains elevated.';
  } else if (lower.includes('swarm') || lower.includes('scan') || lower.includes('analyz') || lower.includes('evad')) {
    swarm = -(2 + Math.min(3, Math.floor(allocation.sensors / 2)));
    power = -2;
    directiveTag = 'VECTOR SHIFT';
    message =
      'Cold-gas attitude jets fired on a 0.4-second offset. Leading debris fragments drifted wide of the docking spine.';
  } else if (lower.includes('shield') || lower.includes('deflect') || lower.includes('brace')) {
    hull = 2 + Math.min(3, Math.floor(allocation.shields / 2));
    swarm = -1;
    power = -4;
    directiveTag = 'DEFLECTOR SURGE';
    message =
      'Magnetic envelope reinforced along the bow quadrant. Minor particulate shear deflected away from primary plating.';
  } else if (lower.includes('power') || lower.includes('reactor') || lower.includes('stabiliz') || lower.includes('energy')) {
    power = 7;
    hull = -1;
    directiveTag = 'CONDUIT RECLAIM';
    message =
      'Dormant capacitor banks bled back into the main bus. Reactor reserve climbs as outer radiators glow dull amber.';
  } else if (stats.hull < 35) {
    hull = 5;
    power = -3;
    directiveTag = 'EMERGENCY PATCH';
    message = `Cycle ${cycle} structural resonance is severe. I diverted auxiliary servos to hold the pressurized core intact.`;
  }

  return {
    message,
    deltas: {
      hull: clampInt(hull, DELTA_BOUNDS.hullMin, DELTA_BOUNDS.hullMax),
      power: clampInt(power, DELTA_BOUNDS.powerMin, DELTA_BOUNDS.powerMax),
      swarm: clampInt(swarm, DELTA_BOUNDS.swarmMin, DELTA_BOUNDS.swarmMax),
    },
    directiveTag,
    fallbackUsed: true,
  };
}

export function sanitizeGenesisPayload(
  raw: unknown,
  fallbackContext: {
    directive: string;
    allocation: PowerAllocation;
    stats: StationStats;
    cycle: number;
  },
): GenesisOutput {
  if (!raw || typeof raw !== 'object') {
    return buildFallbackGenesis(
      fallbackContext.directive,
      fallbackContext.allocation,
      fallbackContext.stats,
      fallbackContext.cycle,
    );
  }

  const record = raw as Record<string, unknown>;
  const rawMessage = typeof record.message === 'string' ? record.message.trim() : '';
  const rawTag =
    typeof record.directiveTag === 'string' && record.directiveTag.trim().length > 0
      ? record.directiveTag.trim().slice(0, 28).toUpperCase()
      : 'DIRECTIVE EXECUTED';

  const rawDeltas = record.deltas as Record<string, unknown> | undefined;
  const hullRaw = rawDeltas && typeof rawDeltas.hull === 'number' ? rawDeltas.hull : NaN;
  const powerRaw = rawDeltas && typeof rawDeltas.power === 'number' ? rawDeltas.power : NaN;
  const swarmRaw = rawDeltas && typeof rawDeltas.swarm === 'number' ? rawDeltas.swarm : NaN;

  if (
    rawMessage.length < 8 ||
    !Number.isFinite(hullRaw) ||
    !Number.isFinite(powerRaw) ||
    !Number.isFinite(swarmRaw)
  ) {
    return buildFallbackGenesis(
      fallbackContext.directive,
      fallbackContext.allocation,
      fallbackContext.stats,
      fallbackContext.cycle,
    );
  }

  const sanitizedMessage = rawMessage.replace(/\s+/g, ' ').slice(0, 360);

  return {
    message: sanitizedMessage,
    deltas: {
      hull: clampInt(hullRaw, DELTA_BOUNDS.hullMin, DELTA_BOUNDS.hullMax),
      power: clampInt(powerRaw, DELTA_BOUNDS.powerMin, DELTA_BOUNDS.powerMax),
      swarm: clampInt(swarmRaw, DELTA_BOUNDS.swarmMin, DELTA_BOUNDS.swarmMax),
    },
    directiveTag: rawTag,
    fallbackUsed: false,
  };
}

export const TURRET_SWARM_DECREASE_PER_HIT = 1;
export const TURRET_SWARM_INCREASE_PER_BREACH = 2;
export const TURRET_DELTA_BOUNDS = {
  swarmMin: -6,
  swarmMax: 8,
} as const;

export function computeTurretSwarmDelta(result?: TurretResult): number {
  if (!result) return 0;
  const destroyed = clampInt(result.destroyed, 0, 999);
  const breached = clampInt(result.breached, 0, 999);
  const rawDelta =
    breached * TURRET_SWARM_INCREASE_PER_BREACH -
    destroyed * TURRET_SWARM_DECREASE_PER_HIT;
  return clampInt(
    rawDelta,
    TURRET_DELTA_BOUNDS.swarmMin,
    TURRET_DELTA_BOUNDS.swarmMax,
  );
}

export function resolveCycle(
  stats: StationStats,
  cycle: number,
  allocation: PowerAllocation,
  genesis: GenesisOutput,
  turretResult?: TurretResult,
): CycleResolution {
  const budget = getAllocationBudget(stats.power);
  const safeAlloc = normalizeAllocation(allocation, budget);
  const totalAllocated = getTotalAllocated(safeAlloc);

  // Baseline system yields
  const hullRepairGain = Math.round(safeAlloc.hullRepair * 1.25);

  // Reactor power economy: unallocated reserve recharges power, full redlining drains power
  const reserveUnits = Math.max(0, budget - totalAllocated);
  const powerFlow = reserveUnits * 2 - Math.round(totalAllocated * 0.65);

  // Swarm escalation accelerates over cycles, partially countered by sensors & shields
  const baseSwarmAdvance = 5 + Math.floor(cycle * 0.65);
  const mitigation =
    Math.floor(safeAlloc.sensors * 0.55) + Math.floor(safeAlloc.shields * 0.25);
  const swarmAdvance = Math.max(2, baseSwarmAdvance - mitigation);

  // When swarm proximity >= 50, debris shear abrades hull unless shields absorb it
  const rawAbrasion = stats.swarm >= 50 ? Math.round((stats.swarm - 45) / 7) : 0;
  const shieldBlock = Math.floor(safeAlloc.shields * 0.85);
  const swarmAbrasion = Math.max(0, rawAbrasion - shieldBlock);

  const boundedGenesis: GenesisDeltas = {
    hull: clampInt(genesis.deltas.hull, DELTA_BOUNDS.hullMin, DELTA_BOUNDS.hullMax),
    power: clampInt(genesis.deltas.power, DELTA_BOUNDS.powerMin, DELTA_BOUNDS.powerMax),
    swarm: clampInt(genesis.deltas.swarm, DELTA_BOUNDS.swarmMin, DELTA_BOUNDS.swarmMax),
  };

  const nextHull = clampInt(
    stats.hull + hullRepairGain - swarmAbrasion + boundedGenesis.hull,
    0,
    100,
  );
  const nextPower = clampInt(
    stats.power + powerFlow + boundedGenesis.power,
    0,
    100,
  );
  const postGenesisSwarm = clampInt(
    stats.swarm + swarmAdvance + boundedGenesis.swarm,
    0,
    100,
  );
  const safeTurretResult: TurretResult = {
    destroyed: clampInt(turretResult?.destroyed ?? 0, 0, 999),
    breached: clampInt(turretResult?.breached ?? 0, 0, 999),
  };
  const turretSwarmDelta = computeTurretSwarmDelta(safeTurretResult);
  const nextSwarm = clampInt(postGenesisSwarm + turretSwarmDelta, 0, 100);

  const nextStats: StationStats = {
    hull: nextHull,
    power: nextPower,
    swarm: nextSwarm,
  };

  let outcome: GameOutcome = 'active';
  let lossReason: LossReason = null;

  if (nextHull <= 0) {
    outcome = 'lost';
    lossReason = 'hull_breach';
  } else if (nextSwarm >= 100) {
    outcome = 'lost';
    lossReason = 'swarm_impact';
  } else if (cycle >= MAX_CYCLES) {
    outcome = 'won';
  }

  return {
    nextStats,
    nextCycle: outcome === 'active' ? cycle + 1 : cycle,
    outcome,
    lossReason,
    breakdown: {
      hullRepairGain,
      swarmAbrasion,
      powerFlow,
      swarmAdvance,
      genesisDeltas: boundedGenesis,
      turretResult: safeTurretResult,
      turretSwarmDelta,
    },
  };
}

export function getStationCondition(stats: StationStats): StationCondition {
  if (stats.hull <= 25 || stats.swarm >= 75 || stats.power <= 15) {
    return 'CRITICAL';
  }
  if (stats.hull <= 55 || stats.swarm >= 50 || stats.power <= 35) {
    return 'CAUTION';
  }
  return 'NOMINAL';
}
