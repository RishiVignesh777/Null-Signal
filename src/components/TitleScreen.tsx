import { useEffect } from 'react';
import { RadarCanvas } from './RadarCanvas';

interface TitleScreenProps {
  onStart: () => void;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onStart]);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#060a09] text-[#e4f2ed]">
      {/* Live animated orbital radar backdrop */}
      <div className="absolute inset-0 opacity-85 pointer-events-none">
        <RadarCanvas
          swarmProximity={32}
          sensorsPower={4}
          shieldsPower={3}
          hullIntegrity={85}
          isProcessing={false}
          mode="backdrop"
        />
      </div>

      {/* Left-third negative space scrim for crisp typography contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#060a09] via-[#060a09]/90 to-transparent pointer-events-none"
      />

      {/* Title Lockup in left calm negative space */}
      <section className="relative z-10 flex h-full max-w-2xl flex-col justify-center px-8 py-12 sm:px-16">
        <div className="mb-6 flex items-center gap-4">
          <svg
            viewBox="0 0 64 64"
            className="h-12 w-12 shrink-0"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="#0c1412"
              stroke="#34d399"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <circle
              cx="32"
              cy="32"
              r="18"
              fill="none"
              stroke="#1d322b"
              strokeWidth="1.5"
            />
            <path
              d="M32 10 L32 22 M32 42 L32 54 M10 32 L22 32 M42 32 L54 32"
              stroke="#34d399"
              strokeWidth="1.5"
            />
            <polygon
              points="32,23 41,32 32,41 23,32"
              fill="#34d399"
              fillOpacity="0.22"
              stroke="#34d399"
              strokeWidth="1.5"
            />
            <circle cx="32" cy="32" r="2.5" fill="#e4f2ed" />
          </svg>
          <span className="text-xs font-mono-tech tracking-[0.22em] text-[#86a399]">
            ORION-9 RELAY TERMINAL
          </span>
        </div>

        <h1 className="font-display text-5xl font-bold tracking-tight text-[#e4f2ed] sm:text-6xl text-balance">
          NULL SIGNAL
        </h1>

        <p className="mt-5 max-w-lg text-sm leading-relaxed text-[#a8c2b9] sm:text-base">
          You are the last technician aboard derelict station ORION-9. Allocate scarce reactor power and issue directives to GENESIS, a newly awakened AI core, to survive 12 cycles before the debris swarm closes in.
        </p>

        <div className="mt-8 flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="min-h-11 bg-[#34d399] px-7 py-3 text-sm font-semibold tracking-wide text-[#060a09] transition-transform duration-150 hover:bg-[#6ee7b7] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399] cursor-pointer whitespace-nowrap shrink-0"
          >
            Initialize Console
          </button>
        </div>

        <p className="mt-10 text-xs font-mono-tech text-[#6c877e]">
          +/- Allocate Power · Select or Type Directive · Enter Transmit
        </p>
      </section>
    </main>
  );
}
