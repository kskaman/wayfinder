import Anthropic from '@anthropic-ai/sdk';
import { env } from '../config/env.js';
import { pool } from '../db/client.js';
import { TomTomMapsProvider } from '../providers/maps/tomtom-maps-provider.js';

/** Checks that each outside dependency really works. Never prints a key. */

type Check = {
  name: string;
  fix: string;
  /** Set for checks that only matter while that maps provider is in use. */
  provider?: 'google' | 'tomtom';
  run: () => Promise<string>;
};

async function callGoogle(url: string, fieldMask: string, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': requireValue('GOOGLE_MAPS_SERVER_KEY'),
      'X-Goog-FieldMask': fieldMask,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return;
  const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  throw new Error(data?.error?.message ?? `HTTP ${response.status}`);
}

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

const point = (latitude: number, longitude: number) => ({
  location: { latLng: { latitude, longitude } },
});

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
    name: 'Google browser key',
    fix: 'Put the Maps JavaScript API key in VITE_GOOGLE_MAPS_BROWSER_KEY, separate from the server key.',
    provider: 'google',
    run: async () => checkBrowserKey('VITE_GOOGLE_MAPS_BROWSER_KEY', 'GOOGLE_MAPS_SERVER_KEY'),
  },
  {
    name: 'Google Places API (New)',
    fix: 'Enable Places API (New) and allow it on the server key.',
    provider: 'google',
    run: async () => {
      await callGoogle('https://places.googleapis.com/v1/places:searchText', 'places.id', {
        textQuery: 'pharmacy',
        pageSize: 1,
      });
      return 'working';
    },
  },
  {
    name: 'Google Routes API',
    fix: 'Enable Routes API and allow it on the server key.',
    provider: 'google',
    run: async () => {
      await callGoogle(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        'routes.duration',
        {
          origin: point(47.5615, -52.7126),
          destination: point(47.5675, -52.7072),
          travelMode: 'DRIVE',
        },
      );
      return 'working';
    },
  },
  {
    name: 'TomTom browser key',
    fix: 'Put the Map Display key in VITE_TOMTOM_BROWSER_KEY, separate from the server key.',
    provider: 'tomtom',
    run: async () => checkBrowserKey('VITE_TOMTOM_BROWSER_KEY', 'TOMTOM_SERVER_KEY'),
  },
  {
    name: 'TomTom Search API',
    fix: 'Put your key in TOMTOM_SERVER_KEY and allow Search API on it.',
    provider: 'tomtom',
    run: async () => {
      await callTomTom('/search/2/search/pharmacy.json', { limit: '1' });
      return 'working';
    },
  },
  {
    name: 'TomTom Routing API',
    fix: 'Put your key in TOMTOM_SERVER_KEY and allow Routing API on it.',
    provider: 'tomtom',
    run: async () => {
      await callTomTom('/routing/1/calculateRoute/47.5615,-52.7126:47.5675,-52.7072/json');
      return 'working';
    },
  },
  {
    name: 'TomTom Matrix Routing API',
    fix: 'Allow Matrix Routing v2 API on the key in TOMTOM_SERVER_KEY.',
    provider: 'tomtom',
    run: async () => {
      const maps = new TomTomMapsProvider(requireValue('TOMTOM_SERVER_KEY'));
      await maps.computeTravelTimes([{ lat: 47.5615, lng: -52.7126 }], [{ lat: 47.5675, lng: -52.7072 }]);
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

for (const { name, fix, provider, run } of checks) {
  const isBackup = provider !== undefined && provider !== env.MAPS_PROVIDER;
  try {
    console.log(`PASS  ${name}: ${await run()}`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (isBackup) {
      console.log(`INFO  ${name}: ${reason} (not in use)`);
      continue;
    }
    failures++;
    console.log(`FAIL  ${name}: ${reason}\n      ${fix}`);
  }
}
await pool.end();

if (env.MAPS_PROVIDER === 'simulated') {
  console.log('\nThe app is showing made-up places. Set MAPS_PROVIDER to google or tomtom for real ones.');
}
console.log(failures ? `\n${failures} checks need attention.` : '\nSetup is complete.');
process.exitCode = failures ? 1 : 0;
