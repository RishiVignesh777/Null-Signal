import type { GameOutcome, LossReason, StationStats } from '../game/rules';

interface EndModalProps {
  outcome: Exclude<GameOutcome, 'active'>;
  lossReason: LossReason;
  cyclesSurvived: number;
  maxCycles: number;
  finalStats: StationStats;
  closingMessage: string;
  onRestart: () => void;
}

export function EndModal({
  outcome,
  lossReason,
  cyclesSurvived,
  maxCycles,
  finalStats,
  closingMessage,
  onRestart,
}: EndModalProps) {
  const isWin = outcome === 'won';

  const heading = isWin
    ? 'ORBITAL CORRIDOR CLEARED'
    : lossReason === 'swarm_impact'
      ? 'SIGNAL LOST — SWARM IMPACT'
      : 'SIGNAL LOST — HULL FAILURE';

  const subheading = isWin
    ? 'ORION-9 drifted clear of the debris corridor with core systems intact.'
    : lossReason === 'swarm_impact'
      ? 'The debris swarm engulfed the outer relay ring before evasive drift completed.'
      : 'Primary hull structural integrity collapsed under cumulative debris shear.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040706]/88 p-4"
    >
      <div className="w-full max-w-lg border border-[#27443a] bg-[#0c1412] p-6 sm:p-8">
        <p
          className={`text-xs font-mono-tech tracking-[0.18em] ${
            isWin ? 'text-[#34d399]' : 'text-[#f43f5e]'
          }`}
        >
          {isWin ? 'SURVIVAL CONFIRMED' : 'TERMINAL TELEMETRY'}
        </p>

        <h2
          id="end-modal-title"
          className="mt-2 font-display text-2xl font-bold text-[#e4f2ed] sm:text-3xl"
        >
          {heading}
        </h2>

        <p className="mt-2 text-xs leading-relaxed text-[#9ab5ab] sm:text-sm">
          {subheading}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="border border-[#1a2d27] bg-[#080e0c] p-3">
            <div className="text-[11px] font-mono-tech text-[#7a978d]">
              CYCLES
            </div>
            <div className="mt-1 font-mono-tech text-lg font-semibold text-[#e4f2ed]">
              {cyclesSurvived}/{maxCycles}
            </div>
          </div>

          <div className="border border-[#1a2d27] bg-[#080e0c] p-3">
            <div className="text-[11px] font-mono-tech text-[#7a978d]">
              FINAL HULL
            </div>
            <div className="mt-1 font-mono-tech text-lg font-semibold text-[#e4f2ed]">
              {finalStats.hull}%
            </div>
          </div>

          <div className="border border-[#1a2d27] bg-[#080e0c] p-3">
            <div className="text-[11px] font-mono-tech text-[#7a978d]">
              POWER
            </div>
            <div className="mt-1 font-mono-tech text-lg font-semibold text-[#e4f2ed]">
              {finalStats.power}%
            </div>
          </div>

          <div className="border border-[#1a2d27] bg-[#080e0c] p-3">
            <div className="text-[11px] font-mono-tech text-[#7a978d]">
              SWARM
            </div>
            <div className="mt-1 font-mono-tech text-lg font-semibold text-[#e4f2ed]">
              {finalStats.swarm}%
            </div>
          </div>
        </div>

        <div className="mt-5 border border-[#1a2d27] bg-[#080e0c] p-3.5">
          <div className="text-[11px] font-mono-tech text-[#22d3ee]">
            GENESIS FINAL LOG
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#cfe3dc]">
            {closingMessage}
          </p>
        </div>

        <div className="mt-6 flex items-center justify-end">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="min-h-11 bg-[#34d399] px-6 py-2.5 text-sm font-semibold text-[#060a09] transition-colors hover:bg-[#6ee7b7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399] cursor-pointer whitespace-nowrap shrink-0"
          >
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
}
