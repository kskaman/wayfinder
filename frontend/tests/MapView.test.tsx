import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MapView } from '../src/components/map/MapView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Browser keys are blank in tests, so the message shows which map was chosen.
it.each([
  ['google', 'VITE_GOOGLE_MAPS_BROWSER_KEY'],
  ['tomtom', 'VITE_TOMTOM_BROWSER_KEY'],
])('draws the map that matches the %s provider', async (mapsProvider, variable) => {
  vi.stubGlobal('fetch', async () => Response.json({ mapsProvider }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MapView points={[]} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(new RegExp(variable))).toBeTruthy();
});
