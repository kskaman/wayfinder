import { expect, it, vi } from 'vitest';
import { GoogleMapsProvider } from '../../src/providers/maps/google-maps-provider.js';

const respondWith = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

// Synthetic, because Google's terms do not allow its content to be stored as test data.
const place = {
  id: 'test-id',
  displayName: { text: 'Test Mall' },
  formattedAddress: '1 Test Road',
  location: { latitude: 47.5, longitude: -52.7 },
};

it('maps a Google place and keeps unknown accessibility as null', async () => {
  const provider = new GoogleMapsProvider('key', respondWith({ places: [place] }));

  expect(await provider.searchPlaces({ query: 'mall' })).toEqual([
    {
      placeId: 'test-id',
      name: 'Test Mall',
      address: '1 Test Road',
      location: { lat: 47.5, lng: -52.7 },
      wheelchairAccessibleParking: null,
    },
  ]);
});

it('treats a response without places as no results', async () => {
  const provider = new GoogleMapsProvider('key', respondWith({}));
  expect(await provider.searchPlaces({ query: 'nothing here' })).toEqual([]);
});

it('rejects malformed data instead of passing it on', async () => {
  const broken = { ...place, location: { latitude: 'north', longitude: -52.7 } };
  const provider = new GoogleMapsProvider('key', respondWith({ places: [broken] }));
  await expect(provider.searchPlaces({ query: 'mall' })).rejects.toThrow();
});

it('rejects coordinates that are not on Earth', async () => {
  const broken = { ...place, location: { latitude: 412, longitude: -52.7 } };
  const provider = new GoogleMapsProvider('key', respondWith({ places: [broken] }));
  await expect(provider.searchPlaces({ query: 'mall' })).rejects.toThrow();
});

it('fails on an HTTP error', async () => {
  const provider = new GoogleMapsProvider('key', respondWith({}, 403));
  await expect(provider.searchPlaces({ query: 'mall' })).rejects.toThrow('403');
});

it('sends the key in a header and biases the search when a location is given', async () => {
  const fetchFn = respondWith({});
  await new GoogleMapsProvider('secret', fetchFn).searchPlaces({
    query: 'mall',
    near: { lat: 47.5, lng: -52.7 },
  });

  const [url, init] = fetchFn.mock.calls[0]!;
  expect(String(url)).not.toContain('secret');
  expect(init?.headers).toMatchObject({ 'X-Goog-Api-Key': 'secret' });
  expect(JSON.parse(String(init?.body)).locationBias.circle.center).toEqual({
    latitude: 47.5,
    longitude: -52.7,
  });
});
