import { expect, it } from 'vitest';
import { SimulatedMapsProvider } from '../../src/providers/maps/simulated-maps-provider.js';

it('turns where a made-up road bends, but not at a stop', async () => {
  const start = { lat: 47.5, lng: -52.7 };
  const east = { lat: 47.5, lng: -52.6 };
  // Due north of the first stop, so the straight route turns there, at the stop.
  const north = { lat: 47.6, lng: -52.6 };
  const [straight, bent] = await new SimulatedMapsProvider().computeRoutes([start, east, north]);

  expect(straight!.turns).toEqual([]);
  // The other way bends north of the line to the first stop, then turns back to it.
  expect(bent!.turns).toEqual([{ at: 1, direction: 'right', text: 'Turn right' }]);
});
