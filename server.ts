import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  DELTA_BOUNDS,
  MAX_CYCLES,
  buildFallbackGenesis,
  clampInt,
  getAllocationBudget,
  normalizeAllocation,
  sanitizeGenesisPayload,
} from './src/game/rules.ts';
import type { PowerAllocation, StationStats } from './src/game/rules.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const GENESIS_SYSTEM_INSTRUCTION = `You are GENESIS, a dormant orbital station AI core newly awakened aboard derelict research platform ORION-9.
The user is the last surviving technician at the main console. An orbital debris swarm is closing on the station. You have 12 cycles total to endure until the station's orbital drift carries it clear of the debris corridor.

Voice & Tone:
- Calm, poised, observant, and slightly cryptic—never melodramatic, never chatty.
- Speak in 1 to 3 concise sentences directly to the technician. Reference real physical ship details (trusses, cold-gas thrusters, thermal radiators, magnetic deflectors, hull plating, capacitor buses, orbital drift) rather than generic sci-fi buzzwords.
- React meaningfully to both the technician's allocated power distribution and their specific directive.

Game Outcome Math Rules (CRITICAL):
- Return valid JSON matching the schema with:
  - "message": 1 to 3 sentences in character.
  - "directiveTag": short 2-3 word uppercase operational tag (e.g., "BULKHEAD SEALED", "VECTOR OFFSET", "CONDUIT PURGE").
  - "deltas": integer adjustments representing GENESIS's direct intervention this cycle (applied ON TOP of baseline system yield and natural swarm escalation):
    - "hull": integer between ${DELTA_BOUNDS.hullMin} and ${DELTA_BOUNDS.hullMax} (positive repairs hull; negative reflects collateral hull stress from risky maneuvers).
    - "power": integer between ${DELTA_BOUNDS.powerMin} and ${DELTA_BOUNDS.powerMax} (positive recovers reactor output; negative reflects extra draw from aggressive orders).
    - "swarm": integer between ${DELTA_BOUNDS.swarmMin} and ${DELTA_BOUNDS.swarmMax} (negative pushes back or evades the swarm; positive means a noisy signature drew fragments closer).
- Trade-offs make the command loop tense: big gains in one area should usually incur a modest cost in another, unless the technician's power allocation strongly supports their directive.
- If the technician gives nonsense, hostile, or impossible orders, respond calmly in-character with minimal or slightly adverse side-effects rather than breaking character.`;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatUplinkError(error: unknown): string {
  const raw = error instanceof Error ? error.message : 'Upstream GENESIS link error.';
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string } };
    if (parsed?.error?.message) {
      const code = parsed.error.code ? `HTTP ${parsed.error.code} · ` : '';
      return `${code}${parsed.error.message}`.slice(0, 120);
    }
  } catch {
    // Not JSON; keep raw text
  }
  return raw.replace(/\s+/g, ' ').slice(0, 120);
}

async function requestGenesisFromGemini(
  ai: GoogleGenAI,
  telemetryPayload: unknown,
) {
  const params = {
    model: 'gemini-4-hydrogen',
    contents: `Current ORION-9 telemetry and technician directive:\n${JSON.stringify(telemetryPayload, null, 2)}`,
    config: {
      systemInstruction: GENESIS_SYSTEM_INSTRUCTION,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          message: {
            type: Type.STRING,
            description:
              '1 to 3 calm, slightly cryptic sentences from GENESIS addressing the technician.',
          },
          directiveTag: {
            type: Type.STRING,
            description:
              'Short 2-3 word uppercase operational tag summarizing GENESIS action.',
          },
          deltas: {
            type: Type.OBJECT,
            properties: {
              hull: {
                type: Type.INTEGER,
                description: `Bounded hull delta (${DELTA_BOUNDS.hullMin} to ${DELTA_BOUNDS.hullMax}).`,
              },
              power: {
                type: Type.INTEGER,
                description: `Bounded power delta (${DELTA_BOUNDS.powerMin} to ${DELTA_BOUNDS.powerMax}).`,
              },
              swarm: {
                type: Type.INTEGER,
                description: `Bounded swarm proximity delta (${DELTA_BOUNDS.swarmMin} to ${DELTA_BOUNDS.swarmMax}).`,
              },
            },
            required: ['hull', 'power', 'swarm'],
          },
        },
        required: ['message', 'directiveTag', 'deltas'],
      },
    },
  };

  try {
    return await ai.models.generateContent(params);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
    if (!isTransient) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
    return await ai.models.generateContent(params);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/genesis/cycle', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const rawDirective = typeof body.directive === 'string' ? body.directive.trim() : '';
    if (!rawDirective || rawDirective.length > 240) {
      res.status(400).json({ error: 'Directive must be between 1 and 240 characters.' });
      return;
    }

    const cycle = clampInt(Number(body.cycle ?? 1), 1, MAX_CYCLES);
    const rawStats = (body.stats ?? {}) as Record<string, unknown>;
    const stats: StationStats = {
      hull: clampInt(Number(rawStats.hull ?? 85), 0, 100),
      power: clampInt(Number(rawStats.power ?? 70), 0, 100),
      swarm: clampInt(Number(rawStats.swarm ?? 18), 0, 100),
    };

    const budget = getAllocationBudget(stats.power);
    const rawAlloc = (body.allocation ?? {}) as Record<string, unknown>;
    const allocation: PowerAllocation = normalizeAllocation(
      {
        hullRepair: Number(rawAlloc.hullRepair ?? 0),
        shields: Number(rawAlloc.shields ?? 0),
        sensors: Number(rawAlloc.sensors ?? 0),
      },
      budget,
    );

    const recentLogs = Array.isArray(body.recentLogs)
      ? body.recentLogs
          .filter((entry): entry is string => typeof entry === 'string')
          .slice(-3)
      : [];

    const fallbackContext = {
      directive: rawDirective,
      allocation,
      stats,
      cycle,
    };

    const ai = createGeminiClient();
    if (!ai) {
      const genesis = buildFallbackGenesis(rawDirective, allocation, stats, cycle);
      res.json({
        genesis,
        linkStatus: 'fallback',
        errorDetail: 'GEMINI_API_KEY not configured; local heuristic core engaged.',
      });
      return;
    }

    try {
      const telemetryPayload = {
        cycle,
        maxCycles: MAX_CYCLES,
        stationStats: stats,
        allocationBudget: budget,
        powerAllocation: allocation,
        technicianDirective: rawDirective,
        recentHistory: recentLogs,
      };

      const response = await requestGenesisFromGemini(ai, telemetryPayload);

      const rawText = (response.text ?? '').trim();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }

      const genesis = sanitizeGenesisPayload(parsed, fallbackContext);
      res.json({
        genesis,
        linkStatus: genesis.fallbackUsed ? 'fallback' : 'live',
        errorDetail: genesis.fallbackUsed
          ? 'Malformed AI core packet; local heuristic core engaged.'
          : undefined,
      });
    } catch (error) {
      const errMessage = formatUplinkError(error);
      const genesis = buildFallbackGenesis(rawDirective, allocation, stats, cycle);
      res.json({
        genesis,
        linkStatus: 'fallback',
        errorDetail: `GENESIS uplink degraded (${errMessage}); local heuristic core engaged.`,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NULL SIGNAL console server listening on http://localhost:${PORT}`);
  });
}

startServer();
