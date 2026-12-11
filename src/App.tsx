import { useCallback, useEffect, useRef, useState } from 'react';
import {
  INITIAL_ALLOCATION,
  INITIAL_STATS,
  MAX_CYCLES,
  PRESET_DIRECTIVES,
  adjustAllocation,
  buildFallbackGenesis,
  getAllocationBudget,
  getStationCondition,
  normalizeAllocation,
  resolveCycle,
} from './game/rules';
import type {
  GameOutcome,
  GamePhase,
  GenesisOutput,
  LossReason,
  PowerAllocation,
  StationStats,
} from './game/rules';
import { EndModal } from './components/EndModal';
import { GenesisTerminal } from './components/GenesisTerminal';
import type { TerminalEntry } from './components/GenesisTerminal';
import { PowerMatrix } from './components/PowerMatrix';
import { RadarCanvas } from './components/RadarCanvas';
import { StationVitals } from './components/StationVitals';
import { TitleScreen } from './components/TitleScreen';
import { TurretPhaseModal } from './components/TurretPhaseModal';
import type { TurretPhaseSummary } from './components/TurretPhaseModal';
import type { TurretOutcome } from './game/turretSim';

const TURRET_SUMMARY_DISPLAY_MS = 1200;

const INITIAL_LOG: TerminalEntry = {
  id: 'init-wake',
  cycle: 0,
  directive: null,
  directiveTag: 'CORE AWAKENED',
  message:
    'Thermal buses online. I am GENESIS. Debris swarm trajectory intersects ORION-9 in twelve orbital cycles—allocate reactor output and issue your first directive.',
  fallbackUsed: false,
};

function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [cycle, setCycle] = useState<number>(1);
  const [stats, setStats] = useState<StationStats>(INITIAL_STATS);
  const [allocation, setAllocation] = useState<PowerAllocation>(INITIAL_ALLOCATION);
  const [directive, setDirective] = useState<string>(PRESET_DIRECTIVES[0].command);
  const [entries, setEntries] = useState<TerminalEntry[]>([INITIAL_LOG]);
  const [lastDeltas, setLastDeltas] = useState<{
    hull: number;
    power: number;
    swarm: number;
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [outcome, setOutcome] = useState<GameOutcome>('active');
  const [lossReason, setLossReason] = useState<LossReason>(null);
  const [closingMessage, setClosingMessage] = useState<string>('');
  const [turretPhaseActive, setTurretPhaseActive] = useState<boolean>(false);
  const [turretApiReady, setTurretApiReady] = useState<boolean>(false);
  const [turretSummary, setTurretSummary] = useState<TurretPhaseSummary | null>(null);
  const turretOutcomeRef = useRef<TurretOutcome>({ destroyed: 0, breached: 0 });
  const turretTimerResolveRef = useRef<(() => void) | null>(null);
  const runIdRef = useRef<number>(0);

  const budget = getAllocationBudget(stats.power);
  const safeAllocation = normalizeAllocation(allocation, budget);
  const condition = getStationCondition(stats);

  // Sync body state attribute for testability & shell state machine
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  const startOrResetGame = useCallback(() => {
    runIdRef.current += 1;
    turretTimerResolveRef.current = null;
    turretOutcomeRef.current = { destroyed: 0, breached: 0 };
    setTurretSummary(null);
    setTurretPhaseActive(false);
    setTurretApiReady(false);
    setStats(INITIAL_STATS);
    setAllocation(INITIAL_ALLOCATION);
    setCycle(1);
    setDirective(PRESET_DIRECTIVES[0].command);
    setEntries([INITIAL_LOG]);
    setLastDeltas(null);
    setIsProcessing(false);
    setOutcome('active');
    setLossReason(null);
    setClosingMessage('');
    setPhase('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const handleAllocationChange = useCallback(
    (system: keyof PowerAllocation, nextVal: number) => {
      setAllocation((prev) => adjustAllocation(prev, system, nextVal, budget));
    },
    [budget],
  );

  const handleBalanceAllocation = useCallback(() => {
    const third = Math.floor(budget / 3);
    const rem = budget - third * 3;
    setAllocation({
      hullRepair: third + (rem >= 1 ? 1 : 0),
      shields: third + (rem >= 2 ? 1 : 0),
      sensors: third,
    });
  }, [budget]);

  const handleTurretTimerComplete = useCallback(() => {
    const resolve = turretTimerResolveRef.current;
    turretTimerResolveRef.current = null;
    resolve?.();
  }, []);

  const handleTransmitDirective = useCallback(async () => {
    const trimmed = directive.trim();
    if (!trimmed || isProcessing || outcome !== 'active') return;

    const activeRunId = runIdRef.current;
    turretOutcomeRef.current = { destroyed: 0, breached: 0 };
    setTurretSummary(null);
    setIsProcessing(true);
    setTurretApiReady(false);
    setTurretPhaseActive(true);

    const currentCycle = cycle;
    const currentStats = stats;
    const currentAlloc = safeAllocation;

    const timerPromise = new Promise<void>((resolve) => {
      turretTimerResolveRef.current = resolve;
    });

    const apiPromise = (async (): Promise<{
      genesis: GenesisOutput;
      errorDetail?: string;
    }> => {
      try {
        const response = await fetch('/api/genesis/cycle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cycle: currentCycle,
            stats: currentStats,
            allocation: currentAlloc,
            directive: trimmed,
            recentLogs: entries
              .slice(-3)
              .map((e) => `Cycle ${e.cycle}: ${e.message}`),
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = (await response.json()) as {
          genesis?: GenesisOutput;
          errorDetail?: string;
        };

        if (!data.genesis) {
          throw new Error('Missing GENESIS payload');
        }
        return { genesis: data.genesis, errorDetail: data.errorDetail };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error';
        return {
          genesis: buildFallbackGenesis(
            trimmed,
            currentAlloc,
            currentStats,
            currentCycle,
          ),
          errorDetail: `Uplink interrupted (${msg}); local heuristic core engaged.`,
        };
      } finally {
        if (runIdRef.current === activeRunId) {
          setTurretApiReady(true);
        }
      }
    })();

    const [{ genesis, errorDetail }] = await Promise.all([
      apiPromise,
      timerPromise,
    ]);

    if (runIdRef.current !== activeRunId) return;

    const finalTurretOutcome: TurretOutcome = { ...turretOutcomeRef.current };
    const resolution = resolveCycle(
      currentStats,
      currentCycle,
      currentAlloc,
      genesis,
      finalTurretOutcome,
    );

    const summaryPayload: TurretPhaseSummary = {
      outcome: resolution.breakdown.turretResult,
      swarmDelta: resolution.breakdown.turretSwarmDelta,
    };

    // Briefly surface intercept tally before closing the radar scope into GENESIS's response
    setTurretSummary(summaryPayload);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, TURRET_SUMMARY_DISPLAY_MS);
    });

    if (runIdRef.current !== activeRunId) return;
    setTurretSummary(null);
    setTurretPhaseActive(false);

    const netDeltas = {
      hull: resolution.nextStats.hull - currentStats.hull,
      power: resolution.nextStats.power - currentStats.power,
      swarm: resolution.nextStats.swarm - currentStats.swarm,
    };

    const nextEntry: TerminalEntry = {
      id: `cycle-${currentCycle}-${Date.now()}`,
      cycle: currentCycle,
      directive: trimmed,
      directiveTag: genesis.directiveTag,
      message: genesis.message,
      fallbackUsed: genesis.fallbackUsed,
      errorDetail,
      turretSummary: {
        destroyed: summaryPayload.outcome.destroyed,
        breached: summaryPayload.outcome.breached,
        swarmDelta: summaryPayload.swarmDelta,
      },
      netDeltas,
    };

    const nextBudget = getAllocationBudget(resolution.nextStats.power);

    setEntries((prev) => [...prev, nextEntry]);
    setStats(resolution.nextStats);
    setAllocation((prev) => normalizeAllocation(prev, nextBudget));
    setLastDeltas(netDeltas);
    setCycle(resolution.nextCycle);
    setIsProcessing(false);

    if (resolution.outcome !== 'active') {
      setOutcome(resolution.outcome);
      setLossReason(resolution.lossReason);
      setClosingMessage(genesis.message);
      setPhase('gameover');
    }
  }, [
    cycle,
    directive,
    entries,
    isProcessing,
    outcome,
    safeAllocation,
    stats,
  ]);

  if (phase === 'title') {
    return (
      <div className="relative h-screen w-screen overflow-hidden">
        <TitleScreen onStart={startOrResetGame} />
        <div className="crt-scanlines fixed inset-0 z-50" />
        <div className="crt-vignette fixed inset-0 z-50" />
      </div>
    );
  }

  const conditionBadgeStyle =
    condition === 'CRITICAL'
      ? 'text-[#f43f5e]'
      : condition === 'CAUTION'
        ? 'text-[#f59e0b]'
        : 'text-[#34d399]';

  const conditionGlyph =
    condition === 'CRITICAL' ? '✖' : condition === 'CAUTION' ? '▲' : '●';

  const projectedSwarmRate = Math.max(
    2,
    5 +
      Math.floor(cycle * 0.65) -
      (Math.floor(safeAllocation.sensors * 0.55) +
        Math.floor(safeAllocation.shields * 0.25)),
  );

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#060a09] text-[#e4f2ed] lg:h-screen lg:overflow-hidden">
      {/* Top Telemetry Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-[#1d322b] bg-[#0a110f] px-3 py-2 sm:px-6 sm:py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-sm sm:text-base font-bold tracking-[0.14em] text-[#e4f2ed] whitespace-nowrap shrink-0">
            NULL SIGNAL
          </span>
          <span
            aria-hidden="true"
            className="hidden text-[#2a473e] md:inline"
          >
            |
          </span>
          <span className="hidden text-xs font-mono-tech text-[#7a978d] md:inline whitespace-nowrap">
            ORION-9 COMMAND CONSOLE
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <div
            data-testid="cycle-counter"
            className="font-mono-tech text-xs sm:text-sm font-semibold text-[#e4f2ed] whitespace-nowrap shrink-0"
          >
            CYCLE {String(cycle).padStart(2, '0')} / {MAX_CYCLES}
          </div>

          <div
            data-testid="station-condition"
            className={`font-mono-tech text-xs font-semibold whitespace-nowrap shrink-0 ${conditionBadgeStyle}`}
          >
            {`${conditionGlyph} ${condition}`}
          </div>

          <button
            type="button"
            onClick={startOrResetGame}
            className="min-h-8 border border-[#233a32] bg-[#0f1916] px-2.5 py-1 text-xs font-mono-tech text-[#a8c2b9] transition-colors hover:border-[#34d399] hover:text-[#e4f2ed] cursor-pointer whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        </div>
      </header>

      {/* Asymmetric Split Console */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 p-4 sm:p-5 lg:min-h-0 lg:grid-cols-12">
        {/* Left Column: Radar Viewport + Vitals */}
        <section className="flex flex-col gap-4 lg:col-span-5 lg:min-h-0">
          <div className="flex flex-col border border-[#1d322b] bg-[#0c1412] lg:flex-1 lg:min-h-0">
            <div className="flex items-center justify-between border-b border-[#182924] px-4 py-2.5">
              <h2 className="font-display text-xs font-semibold tracking-[0.16em] text-[#86a399]">
                SWARM PROXIMITY RADAR
              </h2>
              <span className="text-[11px] font-mono-tech text-[#6c877e]">
                EST. DRIFT +{projectedSwarmRate}/CYC
              </span>
            </div>

            <div className="relative h-64 w-full bg-[#080e0c] sm:h-72 lg:h-auto lg:flex-1 lg:min-h-[220px]">
              <RadarCanvas
                swarmProximity={stats.swarm}
                sensorsPower={safeAllocation.sensors}
                shieldsPower={safeAllocation.shields}
                hullIntegrity={stats.hull}
                isProcessing={isProcessing}
                mode="console"
                paused={turretPhaseActive}
              />

              <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tech text-[#7a978d]">
                <span>SHIELD ARC: {safeAllocation.shields}</span>
                <span>SENSOR LOCK: {safeAllocation.sensors}</span>
              </div>
            </div>
          </div>

          <StationVitals stats={stats} lastDeltas={lastDeltas} />
        </section>

        {/* Right Column: Power Allocation + GENESIS Terminal */}
        <section className="flex flex-col gap-4 lg:col-span-7 lg:min-h-0">
          <PowerMatrix
            allocation={safeAllocation}
            budget={budget}
            disabled={isProcessing || outcome !== 'active'}
            onChange={handleAllocationChange}
            onBalance={handleBalanceAllocation}
          />

          <GenesisTerminal
            entries={entries}
            directive={directive}
            isProcessing={isProcessing}
            disabled={outcome !== 'active'}
            onDirectiveChange={setDirective}
            onSubmit={handleTransmitDirective}
          />
        </section>
      </main>

      {phase === 'gameover' && outcome !== 'active' && (
        <EndModal
          outcome={outcome}
          lossReason={lossReason}
          cyclesSurvived={cycle}
          maxCycles={MAX_CYCLES}
          finalStats={stats}
          closingMessage={closingMessage}
          onRestart={startOrResetGame}
        />
      )}

      {turretPhaseActive && (
        <TurretPhaseModal
          cycle={cycle}
          apiReady={turretApiReady}
          shieldsPower={safeAllocation.shields}
          sensorsPower={safeAllocation.sensors}
          hullIntegrity={stats.hull}
          outcomeRef={turretOutcomeRef}
          summary={turretSummary}
          onTimerComplete={handleTurretTimerComplete}
        />
      )}

      {/* Subtle CRT overlays */}
      <div className="crt-scanlines fixed inset-0 z-50" />
      <div className="crt-vignette fixed inset-0 z-50" />
    </div>
  );
}
