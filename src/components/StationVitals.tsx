import type { StationStats } from '../game/rules';

interface StationVitalsProps {
  stats: StationStats;
  lastDeltas: { hull: number; power: number; swarm: number } | null;
}

function formatDelta(val: number): string {
  if (val > 0) return `+${val}`;
  return `${val}`;
}

export function StationVitals({ stats, lastDeltas }: StationVitalsProps) {
  const hullState =
    stats.hull <= 25 ? 'CRITICAL' : stats.hull <= 55 ? 'STRESSED' : 'INTACT';
  const hullColor =
    stats.hull <= 25
      ? 'text-[#f43f5e]'
      : stats.hull <= 55
        ? 'text-[#f59e0b]'
        : 'text-[#34d399]';
  const hullBarColor =
    stats.hull <= 25
      ? 'bg-[#f43f5e]'
      : stats.hull <= 55
        ? 'bg-[#f59e0b]'
        : 'bg-[#34d399]';

  const powerState =
    stats.power <= 20 ? 'DEPLETED' : stats.power <= 45 ? 'STRAINED' : 'CHARGED';
  const powerColor =
    stats.power <= 20
      ? 'text-[#f43f5e]'
      : stats.power <= 45
        ? 'text-[#f59e0b]'
        : 'text-[#22d3ee]';
  const powerBarColor =
    stats.power <= 20
      ? 'bg-[#f43f5e]'
      : stats.power <= 45
        ? 'bg-[#f59e0b]'
        : 'bg-[#22d3ee]';

  const swarmState =
    stats.swarm >= 75 ? 'IMMINENT' : stats.swarm >= 45 ? 'CLOSING' : 'DISTANT';
  const swarmColor =
    stats.swarm >= 75
      ? 'text-[#f43f5e]'
      : stats.swarm >= 45
        ? 'text-[#f59e0b]'
        : 'text-[#34d399]';
  const swarmBarColor =
    stats.swarm >= 75
      ? 'bg-[#f43f5e]'
      : stats.swarm >= 45
        ? 'bg-[#f59e0b]'
        : 'bg-[#34d399]';

  const rows = [
    {
      id: 'hull',
      label: 'Hull Integrity',
      value: stats.hull,
      stateText: hullState,
      textColor: hullColor,
      barColor: hullBarColor,
      delta: lastDeltas ? lastDeltas.hull : null,
      inverseGood: false,
    },
    {
      id: 'power',
      label: 'Reactor Power',
      value: stats.power,
      stateText: powerState,
      textColor: powerColor,
      barColor: powerBarColor,
      delta: lastDeltas ? lastDeltas.power : null,
      inverseGood: false,
    },
    {
      id: 'swarm',
      label: 'Swarm Proximity',
      value: stats.swarm,
      stateText: swarmState,
      textColor: swarmColor,
      barColor: swarmBarColor,
      delta: lastDeltas ? lastDeltas.swarm : null,
      inverseGood: true,
    },
  ];

  return (
    <div
      className="border border-[#1d322b] bg-[#0c1412] p-4"
      aria-label="Station telemetry vitals"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#182924] pb-2">
        <h2 className="font-display text-xs font-semibold tracking-[0.16em] text-[#86a399]">
          STATION VITALS
        </h2>
        <span className="text-[11px] font-mono-tech text-[#6c877e]">
          SCALE 0–100
        </span>
      </div>

      <div className="space-y-3.5">
        {rows.map((row) => {
          const deltaIsPositive =
            row.delta !== null &&
            (row.inverseGood ? row.delta < 0 : row.delta > 0);
          const deltaIsNegative =
            row.delta !== null &&
            (row.inverseGood ? row.delta > 0 : row.delta < 0);

          return (
            <div key={row.id} data-testid={`stat-${row.id}`}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-xs font-medium text-[#cfe3dc]">
                    {row.label}
                  </span>
                  <span className={`text-[11px] font-mono-tech ${row.textColor}`}>
                    {row.stateText}
                  </span>
                </div>

                <div className="flex items-baseline gap-2 font-mono-tech">
                  {row.delta !== null && row.delta !== 0 && (
                    <span
                      className={`text-xs ${
                        deltaIsPositive
                          ? 'text-[#34d399]'
                          : deltaIsNegative
                            ? 'text-[#f43f5e]'
                            : 'text-[#86a399]'
                      }`}
                    >
                      {formatDelta(row.delta)}
                    </span>
                  )}
                  <span
                    className={`text-lg font-semibold leading-none ${row.textColor}`}
                  >
                    {row.value}
                  </span>
                </div>
              </div>

              <div className="h-2 w-full bg-[#13201c] border border-[#1c2f29] overflow-hidden">
                <div
                  className={`h-full transition-transform duration-200 origin-left ${row.barColor}`}
                  style={{ transform: `scaleX(${row.value / 100})` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
