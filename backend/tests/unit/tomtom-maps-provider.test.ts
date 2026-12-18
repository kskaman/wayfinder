import { expect, it, vi } from 'vitest';
import { TomTomMapsProvider } from '../../src/providers/maps/tomtom-maps-provider.js';

const respondWith = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

const business = {
  id: 'poi-1',
  poi: { name: 'Test Mall' },
  address: { freeformAddress: '1 Test Road, Testville' },
  position: { lat: 47.5, lon: -52.7 },
};
const street = {
  id: 'street-1',
  address: { freeformAddress: 'Test Road, Testville' },
  position: { lat: 47.6, lon: -52.8 },
};

it('maps businesses and streets, and leaves accessibility unknown', async () => {
  const provider = new TomTomMapsProvider('key', respondWith({ results: [business, street] }));

  expect(await provider.searchPlaces({ query: 'test' })).toEqual([
    {
      placeId: 'poi-1',
      name: 'Test Mall',
      address: '1 Test Road, Testville',
      location: { lat: 47.5, lng: -52.7 },
      wheelchairAccessibleParking: null,
    },
    {
      placeId: 'street-1',
      name: 'Test Road, Testville',
      address: '',
      location: { lat: 47.6, lng: -52.8 },
      wheelchairAccessibleParking: null,
    },
  ]);
});

it('cannot be steered to another address by the search text', async () => {
  const fetchFn = respondWith({ results: [] });
  await new TomTomMapsProvider('key', fetchFn).searchPlaces({
    query: '../../routing/1?key=other&x=/',
    near: { lat: 47.5, lng: -52.7 },
  });

  const url = new URL(String(fetchFn.mock.calls[0]![0]));
  expect(url.host).toBe('api.tomtom.com');
  expect(url.pathname).toMatch(/^\/search\/2\/search\/[^/]+\.json$/);
  expect(url.searchParams.getAll('key')).toEqual(['key']);
  expect(url.searchParams.get('lon')).toBe('-52.7');
});

it('fails without revealing the key', async () => {
  const provider = new TomTomMapsProvider('secret', respondWith({}, 403));
  const error = await provider.searchPlaces({ query: 'mall' }).catch((e: unknown) => e);
  expect(String(error)).toContain('403');
  expect(String(error)).not.toContain('secret');
});

it('rejects malformed data instead of passing it on', async () => {
  const broken = { ...business, position: { lat: 'north', lon: -52.7 } };
  const provider = new TomTomMapsProvider('key', respondWith({ results: [broken] }));
  await expect(provider.searchPlaces({ query: 'mall' })).rejects.toThrow();
});
