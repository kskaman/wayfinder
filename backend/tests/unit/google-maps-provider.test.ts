import { describe, expect, it, vi } from 'vitest';
import { GoogleMapsProvider } from '../../src/providers/maps/google-maps-provider.js';

const respondWith = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

// Synthetic, because Google's terms do not allow its content to be stored as test data.
const place = {
  id: 'test-id',
  displayName: { text: 'Test Mall' },
  formattedAddress: '1 Test Road',
  location: { latitude: 47.5, longitude: -52.7 },
  businessStatus: 'OPERATIONAL',
  utcOffsetMinutes: -210,
  currentOpeningHours: {
    periods: [
      {
        open: { date: { year: 2026, month: 12, day: 18 }, hour: 8, minute: 30 },
        close: { date: { year: 2026, month: 12, day: 18 }, hour: 21 },
      },
    ],
  },
};

it('maps a Google place and keeps unknown accessibility as null', async () => {
  const provider = new GoogleMapsProvider('key', respondWith({ places: [place] }));

  expect(await provider.searchPlaces({ query: 'mall' })).toEqual([
    {
      placeId: 'test-id',
      name: 'Test Mall',
      address: '1 Test Road',
      location: { lat: 47.5, lng: -52.7 },
      kind: 'business',
      openPeriods: [{ opens: '2026-12-18T12:00:00.000Z', closes: '2026-12-19T00:30:00.000Z' }],
      wheelchairAccessibleParking: null,
    },
  ]);
});

it('does not guess opening hours that Google leaves out', async () => {
  const { currentOpeningHours: _, ...withoutHours } = place;
  const provider = new GoogleMapsProvider('key', respondWith({ places: [withoutHours] }));
  expect((await provider.searchPlaces({ query: 'mall' }))[0]!.openPeriods).toBeNull();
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

describe('routes', () => {
  const a = { lat: 47.5, lng: -52.7 };
  const b = { lat: 47.6, lng: -52.8 };

  it('reads legs, durations and the line to draw', async () => {
    const fetchFn = respondWith({
      routes: [
        {
          // The second leg has no distance: Google leaves out zeros.
          legs: [{ distanceMeters: 1000, duration: '60.4s' }, { duration: '0s' }],
          polyline: {
            geoJsonLinestring: {
              coordinates: [
                [-52.7, 47.5],
                [-52.8, 47.6],
              ],
            },
          },
        },
      ],
    });
    const route = await new GoogleMapsProvider('key', fetchFn).computeRoute([a, b, b]);

    expect(route).toEqual({
      distanceM: 1000,
      durationS: 60,
      legs: [
        { distanceM: 1000, durationS: 60 },
        { distanceM: 0, durationS: 0 },
      ],
      path: [a, b],
      trafficIncluded: true,
    });
    expect(JSON.parse(String(fetchFn.mock.calls[0]![1]?.body)).intermediates).toHaveLength(1);
  });

  it('reads an empty answer as no route', async () => {
    expect(await new GoogleMapsProvider('key', respondWith({})).computeRoute([a, b])).toBeNull();
  });

  it('places travel times by index and marks unreachable pairs', async () => {
    const provider = new GoogleMapsProvider(
      'key',
      respondWith([
        { originIndex: 1, destinationIndex: 0, status: {}, condition: 'ROUTE_NOT_FOUND' },
        { condition: 'ROUTE_EXISTS', distanceMeters: 500, duration: '50s' },
      ]),
    );
    expect(await provider.computeTravelTimes([a, b], [b])).toEqual([
      [{ distanceM: 500, durationS: 50 }],
      [null],
    ]);
  });

  it('does not report a failed calculation as unreachable', async () => {
    const provider = new GoogleMapsProvider('key', respondWith([{ status: { code: 13 } }]));
    await expect(provider.computeTravelTimes([a], [b])).rejects.toThrow();
  });
});
