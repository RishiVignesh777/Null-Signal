import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { PRESET_DIRECTIVES } from '../game/rules';

export interface TerminalEntry {
  id: string;
  cycle: number;
  directive: string | null;
  directiveTag: string;
  message: string;
  fallbackUsed: boolean;
  errorDetail?: string;
  turretSummary?: {
    destroyed: number;
    breached: number;
    swarmDelta: number;
  };
  netDeltas?: {
    hull: number;
    power: number;
    swarm: number;
  };
}

interface GenesisTerminalProps {
  entries: TerminalEntry[];
  directive: string;
  isProcessing: boolean;
  disabled: boolean;
  onDirectiveChange: (val: string) => void;
  onSubmit: () => void;
}

function TypewriterText({
  text,
  animate,
}: {
  text: string;
  animate: boolean;
}) {
  const [visibleLen, setVisibleLen] = useState(animate ? 0 : text.length);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!animate || prefersReduced) {
      setVisibleLen(text.length);
      return;
    }

    setVisibleLen(0);
    let current = 0;
    const stepMs = 12;
    const timer = window.setInterval(() => {
      current += 2;
      if (current >= text.length) {
        setVisibleLen(text.length);
        window.clearInterval(timer);
      } else {
        setVisibleLen(current);
      }
    }, stepMs);

    return () => window.clearInterval(timer);
  }, [text, animate]);

  return (
    <span
      onClick={() => setVisibleLen(text.length)}
      className="cursor-text"
    >
      {text.slice(0, visibleLen)}
      {visibleLen < text.length && (
        <span className="inline-block w-1.5 h-3.5 align-middle ml-0.5 bg-[#34d399]" />
      )}
    </span>
  );
}

function formatSigned(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

export function GenesisTerminal({
  entries,
  directive,
  isProcessing,
  disabled,
  onDirectiveChange,
  onSubmit,
}: GenesisTerminalProps) {
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = feedRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries.length, isProcessing]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled && !isProcessing && directive.trim().length > 0) {
      onSubmit();
    }
  };

  const latestId = entries.length > 0 ? entries[entries.length - 1].id : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col border border-[#1d322b] bg-[#0c1412]">
      {/* Terminal Header */}
      <div className="flex items-center justify-between border-b border-[#182924] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xs font-semibold tracking-[0.16em] text-[#86a399]">
            GENESIS CORE TERMINAL
          </h2>
          <span className="text-[11px] font-mono-tech text-[#6c877e]">
            AI CHANNEL · ORION-9
          </span>
        </div>
        <span
          className={`text-[11px] font-mono-tech ${
            isProcessing ? 'text-[#22d3ee]' : 'text-[#34d399]'
          }`}
        >
          {isProcessing ? 'SYNTHESIZING' : 'READY'}
        </span>
      </div>

      {/* Log Stream */}
      <div
        ref={feedRef}
        data-testid="genesis-feed"
        aria-live="polite"
        className="terminal-scroll min-h-[200px] flex-1 space-y-4 overflow-y-auto p-4 bg-[#080d0c]"
      >
        {entries.map((entry) => {
          const isLatest = entry.id === latestId && entry.cycle > 0;
          return (
            <article
              key={entry.id}
              className="border-b border-[#13201c] pb-3.5 last:border-b-0 last:pb-0"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tech text-[#7a978d]">
                <span className="text-[#34d399]">
                  CYCLE {String(entry.cycle).padStart(2, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#22d3ee]">{entry.directiveTag}</span>
                {entry.fallbackUsed && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#f59e0b]">LOCAL FALLBACK</span>
                  </>
                )}
              </div>

              {entry.directive && (
                <p className="mt-1.5 text-xs font-mono-tech text-[#86a399]">
                  ORDER: {entry.directive}
                </p>
              )}

              {entry.turretSummary && (
                <p
                  data-testid="entry-turret-summary"
                  className="mt-1 text-[11px] font-mono-tech text-[#86a399]"
                >
                  DEFENSE:{' '}
                  <span className="text-[#cfe3dc]">
                    {entry.turretSummary.destroyed}/
                    {entry.turretSummary.destroyed + entry.turretSummary.breached}{' '}
                    intercepted
                  </span>{' '}
                  <span aria-hidden="true">·</span> SWARM{' '}
                  <span
                    className={
                      entry.turretSummary.swarmDelta < 0
                        ? 'text-[#34d399]'
                        : entry.turretSummary.swarmDelta > 0
                          ? 'text-[#f43f5e]'
                          : 'text-[#cfe3dc]'
                    }
                  >
                    {formatSigned(entry.turretSummary.swarmDelta)}
                  </span>
                </p>
              )}

              <p className="mt-1.5 text-sm leading-relaxed text-[#e4f2ed]">
                <TypewriterText text={entry.message} animate={isLatest} />
              </p>

              {entry.errorDetail && (
                <p className="mt-1 text-[11px] font-mono-tech text-[#f59e0b]">
                  {entry.errorDetail}
                </p>
              )}

              {entry.netDeltas && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono-tech text-[#86a399]">
                  <span>
                    HULL{' '}
                    <span
                      className={
                        entry.netDeltas.hull > 0
                          ? 'text-[#34d399]'
                          : entry.netDeltas.hull < 0
                            ? 'text-[#f43f5e]'
                            : 'text-[#cfe3dc]'
                      }
                    >
                      {formatSigned(entry.netDeltas.hull)}
                    </span>
                  </span>
                  <span aria-hidden="true">/</span>
                  <span>
                    PWR{' '}
                    <span
                      className={
                        entry.netDeltas.power > 0
                          ? 'text-[#22d3ee]'
                          : entry.netDeltas.power < 0
                            ? 'text-[#f59e0b]'
                            : 'text-[#cfe3dc]'
                      }
                    >
                      {formatSigned(entry.netDeltas.power)}
                    </span>
                  </span>
                  <span aria-hidden="true">/</span>
                  <span>
                    SWARM{' '}
                    <span
                      className={
                        entry.netDeltas.swarm > 0
                          ? 'text-[#f43f5e]'
                          : entry.netDeltas.swarm < 0
                            ? 'text-[#34d399]'
                            : 'text-[#cfe3dc]'
                      }
                    >
                      {formatSigned(entry.netDeltas.swarm)}
                    </span>
                  </span>
                </div>
              )}
            </article>
          );
        })}

        {isProcessing && (
          <div
            data-testid="genesis-loading"
            className="border border-[#1c3533] bg-[#0a1414] px-3.5 py-2.5 text-xs font-mono-tech text-[#22d3ee]"
          >
            GENESIS IS PROCESSING...
          </div>
        )}
      </div>

      {/* Directive Presets + Input */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-[#182924] bg-[#0c1412] p-4 space-y-3"
      >
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-tech text-[#86a399]">
              DIRECTIVE PRESETS
            </span>
            <div className="flex items-center gap-3">
              <span className="hidden text-[11px] font-mono-tech text-[#6c877e] sm:inline">
                Select preset or write custom order
              </span>
              {directive.length > 0 && (
                <button
                  type="button"
                  disabled={disabled || isProcessing}
                  onClick={() => onDirectiveChange('')}
                  className="text-[11px] font-mono-tech text-[#86a399] underline underline-offset-2 hover:text-[#e4f2ed] disabled:opacity-45 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PRESET_DIRECTIVES.map((preset) => {
              const isSelected = directive.trim() === preset.command;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={disabled || isProcessing}
                  onClick={() => onDirectiveChange(preset.command)}
                  className={`min-h-10 border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                    isSelected
                      ? 'border-[#34d399] bg-[#12241e] text-[#e4f2ed]'
                      : 'border-[#1f342d] bg-[#09110f] text-[#b4ccc3] hover:border-[#34d399]/60 hover:text-[#e4f2ed]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">
                    {preset.label}
                  </div>
                  <div className="text-[11px] text-[#7a978d] truncate">
                    {preset.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="directive-input" className="sr-only">
            Directive to GENESIS
          </label>
          <input
            id="directive-input"
            type="text"
            value={directive}
            maxLength={180}
            disabled={disabled || isProcessing}
            onChange={(e) => onDirectiveChange(e.target.value)}
            placeholder="Issue directive to GENESIS..."
            className="min-h-11 flex-1 border border-[#233a32] bg-[#070c0b] px-3.5 py-2 text-xs text-[#e4f2ed] placeholder-[#59736a] focus:border-[#34d399] focus:outline-none disabled:opacity-45"
          />

          <button
            type="submit"
            disabled={disabled || isProcessing || directive.trim().length === 0}
            className="min-h-11 bg-[#34d399] px-5 py-2.5 text-xs font-semibold tracking-wide text-[#060a09] transition-colors hover:bg-[#6ee7b7] disabled:bg-[#193028] disabled:text-[#5d7a70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399] cursor-pointer whitespace-nowrap shrink-0"
          >
            {isProcessing ? 'Processing...' : 'Transmit Directive'}
          </button>
        </div>
      </form>
    </div>
  );
}
