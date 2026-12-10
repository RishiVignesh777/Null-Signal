import { Minus, Plus } from 'lucide-react';
import { getTotalAllocated } from '../game/rules';
import type { PowerAllocation } from '../game/rules';

interface PowerMatrixProps {
  allocation: PowerAllocation;
  budget: number;
  disabled: boolean;
  onChange: (system: keyof PowerAllocation, nextVal: number) => void;
  onBalance: () => void;
}

const SYSTEMS: Array<{
  key: keyof PowerAllocation;
  name: string;
  effectHint: string;
  accentClass: string;
}> = [
  {
    key: 'hullRepair',
    name: 'Hull Repair',
    effectHint: '+1.25 hull per unit · seals micro-fractures',
    accentClass: 'text-[#34d399]',
  },
  {
    key: 'shields',
    name: 'Shields',
    effectHint: 'Absorbs debris shear & slows swarm breach',
    accentClass: 'text-[#22d3ee]',
  },
  {
    key: 'sensors',
    name: 'Sensors',
    effectHint: 'Sharpens radar & reduces swarm advance',
    accentClass: 'text-[#f59e0b]',
  },
];

export function PowerMatrix({
  allocation,
  budget,
  disabled,
  onChange,
  onBalance,
}: PowerMatrixProps) {
  const allocated = getTotalAllocated(allocation);
  const reserve = Math.max(0, budget - allocated);

  return (
    <div
      className="border border-[#1d322b] bg-[#0c1412] p-4"
      aria-label="Reactor power distribution"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#182924] pb-2">
        <div>
          <h2 className="font-display text-xs font-semibold tracking-[0.16em] text-[#86a399]">
            POWER ALLOCATION
          </h2>
          <p className="mt-0.5 text-[11px] font-mono-tech text-[#6c877e]">
            UNALLOCATED RESERVE (+{reserve * 2} PWR RECHARGE)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span
            data-testid="power-pool-readout"
            className="text-xs font-mono-tech text-[#e4f2ed]"
          >
            ASSIGNED {allocated} / {budget}
          </span>
          <button
            type="button"
            onClick={onBalance}
            disabled={disabled}
            className="min-h-8 border border-[#243e35] bg-[#111d1a] px-2.5 py-1 text-[11px] font-mono-tech text-[#a8c2b9] transition-colors hover:border-[#34d399] hover:text-[#e4f2ed] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
          >
            Balance
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {SYSTEMS.map((sys) => {
          const val = allocation[sys.key];
          const maxPossible = val + reserve;

          return (
            <div
              key={sys.key}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={`slider-${sys.key}`}
                    className={`text-xs font-semibold ${sys.accentClass}`}
                  >
                    {sys.name}
                  </label>
                  <span
                    data-testid={`alloc-${sys.key}`}
                    className="text-xs font-mono-tech text-[#e4f2ed] sm:hidden"
                  >
                    {val} / {budget}
                  </span>
                </div>
                <p className="text-[11px] text-[#7a978d] truncate">
                  {sys.effectHint}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Decrease ${sys.name} power`}
                  disabled={disabled || val <= 0}
                  onClick={() => onChange(sys.key, val - 1)}
                  className="flex h-10 w-10 items-center justify-center border border-[#233a32] bg-[#101a17] text-[#cfe3dc] transition-colors hover:border-[#34d399] hover:text-[#34d399] disabled:opacity-35 cursor-pointer shrink-0"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <input
                  id={`slider-${sys.key}`}
                  type="range"
                  min={0}
                  max={budget}
                  step={1}
                  value={val}
                  disabled={disabled}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    onChange(sys.key, Math.min(parsed, maxPossible));
                  }}
                  aria-label={`${sys.name} power slider`}
                  className="console-slider w-28 sm:w-32 disabled:opacity-45"
                />

                <button
                  type="button"
                  aria-label={`Increase ${sys.name} power`}
                  disabled={disabled || reserve <= 0}
                  onClick={() => onChange(sys.key, val + 1)}
                  className="flex h-10 w-10 items-center justify-center border border-[#233a32] bg-[#101a17] text-[#cfe3dc] transition-colors hover:border-[#34d399] hover:text-[#34d399] disabled:opacity-35 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <span
                  data-testid={`alloc-desktop-${sys.key}`}
                  className="hidden w-10 text-right font-mono-tech text-sm font-semibold text-[#e4f2ed] sm:inline-block"
                >
                  {val}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
