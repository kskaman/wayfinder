import Anthropic from '@anthropic-ai/sdk';
import { env } from '../config/env.js';
import { pool } from '../db/client.js';
import { TomTomMapsProvider } from '../providers/maps/tomtom-maps-provider.js';

/** Checks that each outside dependency really works. Never prints a key. */

type Check = {
  name: string;
  fix: string;
  /** Set for checks that only matter while TomTom is in use. */
  onlyForTomTom?: true;
  run: () => Promise<string>;
};

function requireValue(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is empty`);
  return value;
}

async function callTomTom(path: string, query: Record<string, string> = {}) {
  const url = new URL(path, 'https://api.tomtom.com');
  url.search = new URLSearchParams({
    ...query,
    key: requireValue('TOMTOM_SERVER_KEY'),
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  // The URL contains the key, so only the status is reported.
  if (!response.ok) throw new Error(`TomTom responded with HTTP ${response.status}`);
}

function checkBrowserKey(browserKey: string, serverKey: string) {
  const value = requireValue(browserKey);
  if (value.includes('://')) throw new Error('It holds a website address, not a key');
  if (value === process.env[serverKey]) throw new Error('It is the same as the server key');
  return 'filled in (open the app to confirm the map loads)';
}

const checks: Check[] = [
  {
    name: 'Database',
    fix: 'Start Docker Desktop, then run "pnpm db:up" and "pnpm db:migrate".',
    run: async () => {
      const { rows } = await pool.query(`select to_regclass('public.trips') as trips`);
      if (!rows[0].trips) throw new Error('Connected, but the tables are missing');
      return 'connected, tables exist';
    },
  },
  {
    name: 'TomTom browser key',
    fix: 'Put the Map Display key in VITE_TOMTOM_BROWSER_KEY, separate from the server key.',
    onlyForTomTom: true,
    run: async () => checkBrowserKey('VITE_TOMTOM_BROWSER_KEY', 'TOMTOM_SERVER_KEY'),
  },
  {
    name: 'TomTom Search API',
    fix: 'Put your key in TOMTOM_SERVER_KEY and allow Search API on it.',
    onlyForTomTom: true,
    run: async () => {
      await callTomTom('/search/2/search/pharmacy.json', { limit: '1' });
      return 'working';
    },
  },
  {
    name: 'TomTom Routing API',
    fix: 'Put your key in TOMTOM_SERVER_KEY and allow Routing API on it.',
    onlyForTomTom: true,
    run: async () => {
      await callTomTom('/routing/1/calculateRoute/47.5615,-52.7126:47.5675,-52.7072/json');
      return 'working';
    },
  },
  {
    name: 'TomTom Matrix Routing API',
    fix: 'Allow Matrix Routing v2 API on the key in TOMTOM_SERVER_KEY.',
    onlyForTomTom: true,
    run: async () => {
      const maps = new TomTomMapsProvider(requireValue('TOMTOM_SERVER_KEY'));
      await maps.computeTravelTimes(
        [{ lat: 47.5615, lng: -52.7126 }],
        [{ lat: 47.5675, lng: -52.7072 }],
      );
      return 'working';
    },
  },
  {
    name: 'Claude API',
    fix: 'Put your key in ANTHROPIC_API_KEY and check that your Console account has credit.',
    run: async () => {
      const client = new Anthropic({ apiKey: requireValue('ANTHROPIC_API_KEY'), timeout: 30_000 });
      // A real message, because listing models would pass even without credit.
      await client.messages.create({
        model: env.CLAUDE_MODEL,
        max_tokens: 64,
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      });
      return `working with ${env.CLAUDE_MODEL}`;
    },
  },
];

let failures = 0;
console.log(`Maps provider in use: ${env.MAPS_PROVIDER}\n`);

for (const { name, fix, onlyForTomTom, run } of checks) {
  const isUnused = onlyForTomTom && env.MAPS_PROVIDER !== 'tomtom';
  try {
    console.log(`PASS  ${name}: ${await run()}`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (isUnused) {
      console.log(`INFO  ${name}: ${reason} (not in use)`);
      continue;
    }
    failures++;
    console.log(`FAIL  ${name}: ${reason}\n      ${fix}`);
  }
}
await pool.end();

if (env.MAPS_PROVIDER === 'simulated') {
  console.log('\nThe app is showing made-up places. Set MAPS_PROVIDER to tomtom for real ones.');
}
console.log(failures ? `\n${failures} checks need attention.` : '\nSetup is complete.');
process.exitCode = failures ? 1 : 0;
