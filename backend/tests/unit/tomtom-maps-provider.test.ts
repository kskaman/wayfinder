import { describe, expect, it, vi } from 'vitest';
import { TomTomMapsProvider } from '../../src/providers/maps/tomtom-maps-provider.js';

const respondWith = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

const business = {
  id: 'poi-1',
  poi: {
    name: 'Test Mall',
    openingHours: {
      timeRanges: [
        {
          startTime: { date: '2026-12-18', hour: 8, minute: 30 },
          endTime: { date: '2026-12-18', hour: 21, minute: 0 },
        },
      ],
    },
    timeZone: { ianaId: 'America/St_Johns' },
  },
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
      kind: 'business',
      // St. John's is three and a half hours behind UTC in winter.
      openPeriods: [{ opens: '2026-12-18T12:00:00.000Z', closes: '2026-12-19T00:30:00.000Z' }],
      wheelchairAccessibleParking: null,
    },
    {
      placeId: 'street-1',
      name: 'Test Road, Testville',
      address: '',
      location: { lat: 47.6, lng: -52.8 },
      kind: 'address',
      openPeriods: null,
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

it('searches for what "gas" means, not for names that contain it', async () => {
  const fetchFn = respondWith({ results: [] });
  const provider = new TomTomMapsProvider('key', fetchFn);
  for (const query of ['Gas', 'Canadian Tire Gas+']) await provider.searchPlaces({ query });
  const searched = fetchFn.mock.calls.map(([url]) =>
    decodeURIComponent(new URL(String(url)).pathname),
  );
  expect(searched).toEqual([
    '/search/2/search/gas station.json',
    '/search/2/search/Canadian Tire Gas+.json',
  ]);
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

describe('routes', () => {
  const a = { lat: 47.5, lng: -52.7 };
  const b = { lat: 47.6, lng: -52.8 };
  const leg = (metres: number, seconds: number) => ({
    summary: { lengthInMeters: metres, travelTimeInSeconds: seconds },
    points: [
      { latitude: 47.5, longitude: -52.7 },
      { latitude: 47.6, longitude: -52.8 },
    ],
  });

  it('adds up the legs', async () => {
    const summary = { trafficDelayInSeconds: 0 };
    const legs = [leg(1000, 60), leg(2000, 120)];
    const fetchFn = respondWith({ routes: [{ legs, summary }] });
    const route = await new TomTomMapsProvider('key', fetchFn).computeRoute([a, b, a]);

    expect(route).toMatchObject({ distanceM: 3000, durationS: 180 });
    expect(route!.traffic).toEqual({ delayS: 0, slowParts: [] });
    expect(route!.path[0]).toEqual(a);
    expect(new URL(String(fetchFn.mock.calls[0]![0])).pathname).toContain(
      '47.500000,-52.700000:47.600000,-52.800000:47.500000,-52.700000',
    );
  });

  it('passes on the turns, but not leaving, arriving or reaching a stop', async () => {
    const instruction = (pointIndex: number, maneuver: string, message = maneuver) => ({
      pointIndex,
      maneuver,
      message,
    });
    const guidance = {
      instructions: [
        instruction(0, 'DEPART'),
        instruction(1, 'TURN_LEFT', 'Turn left onto Queen St'),
        instruction(1, 'WAYPOINT_REACHED'),
        instruction(2, 'KEEP_RIGHT', 'Keep right at Water St'),
        instruction(2, 'SOMETHING_NEW'),
        instruction(3, 'ARRIVE_RIGHT'),
        // Not on the line, so it could never be shown at the right place.
        instruction(9, 'TURN_RIGHT'),
      ],
    };
    const body = { legs: [leg(1000, 60), leg(2000, 120)], summary: {}, guidance };
    const fetchFn = respondWith({ routes: [body] });
    const route = await new TomTomMapsProvider('key', fetchFn).computeRoute([a, b, a]);

    expect(route!.turns).toEqual([
      { at: 1, direction: 'left', text: 'Turn left onto Queen St' },
      { at: 2, direction: 'slight_right', text: 'Keep right at Water St' },
    ]);
    const url = new URL(String(fetchFn.mock.calls[0]![0]));
    expect(url.searchParams.get('instructionsType')).toBe('text');
  });

  it('passes on the delay and where it is', async () => {
    const jam = { startPointIndex: 1, endPointIndex: 3, sectionType: 'TRAFFIC' };
    const body = {
      legs: [leg(1000, 360), leg(2000, 120)],
      summary: { trafficDelayInSeconds: 300 },
      sections: [jam],
    };
    const fetchFn = respondWith({ routes: [body] });
    const route = await new TomTomMapsProvider('key', fetchFn).computeRoute([a, b, a]);

    expect(route!.traffic).toEqual({ delayS: 300, slowParts: [{ from: 1, to: 3 }] });
    expect(new URL(String(fetchFn.mock.calls[0]![0])).searchParams.get('sectionType')).toBe(
      'traffic',
    );
  });

  it('asks for other roads in the same request, best first', async () => {
    const summary = { trafficDelayInSeconds: 0 };
    const routes = [60, 90, 120].map((seconds) => ({ legs: [leg(1000, seconds)], summary }));
    const fetchFn = respondWith({ routes });
    const found = await new TomTomMapsProvider('key', fetchFn).computeRoutes([a, b]);

    expect(found.map((route) => route.durationS)).toEqual([60, 90, 120]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchFn.mock.calls[0]![0]));
    expect(url.searchParams.get('maxAlternatives')).toBe('2');
  });

  it('keeps to chosen roads, with the stops as positions along them', async () => {
    const summary = { trafficDelayInSeconds: 0 };
    const fetchFn = respondWith({ routes: [{ legs: [leg(1, 1), leg(1, 1)], summary }] });
    const c = { lat: 47.7, lng: -52.9 };
    const roads = [
      [a, c, b],
      [b, a],
    ];
    await new TomTomMapsProvider('key', fetchFn).computeRoute([a, b, a], roads);

    const [url, init] = fetchFn.mock.calls[0]!;
    // TomTom refuses stops in the address together with roads to keep to.
    expect(new URL(String(url)).pathname).toContain(
      '/47.500000,-52.700000:47.500000,-52.700000/json',
    );
    const body = JSON.parse(String(init!.body));
    expect(body.supportingPoints).toHaveLength(5);
    expect(body.supportingPoints[1]).toEqual({ latitude: 47.7, longitude: -52.9 });
    expect(body.pointWaypoints).toEqual([
      { waypointSourceType: 'USER_DEFINED', supportingPointIndex: 2 },
    ]);
  });

  it('starts the way the car is going, except on roads the driver picked', async () => {
    const summary = { trafficDelayInSeconds: 0 };
    const headingSent = async (roads?: (typeof a)[][]) => {
      const fetchFn = respondWith({ routes: [{ legs: [leg(1, 1)], summary }] });
      await new TomTomMapsProvider('key', fetchFn).computeRoute([a, b], roads, 270);
      return new URL(String(fetchFn.mock.calls[0]![0])).searchParams.get('vehicleHeading');
    };
    expect(await headingSent()).toBe('270');
    expect(await headingSent([[a, b]])).toBeNull();
  });

  it('rejects a route with a missing leg', async () => {
    const provider = new TomTomMapsProvider(
      'key',
      respondWith({ routes: [{ legs: [leg(1, 1)], summary: {} }] }),
    );
    await expect(provider.computeRoute([a, b, a])).rejects.toThrow('one leg per stop');
  });

  it('tells an impossible trip apart from a refused request', async () => {
    const refuse = (code: string) =>
      new TomTomMapsProvider('secret', respondWith({ detailedError: { code } }, 400));

    expect(await refuse('NO_ROUTE_FOUND').computeRoute([a, b])).toBeNull();
    const error = await refuse('INVALID_REQUEST')
      .computeRoute([a, b])
      .catch((e: unknown) => e);
    expect(String(error)).toContain('400');
    expect(String(error)).not.toContain('secret');
  });
});

describe('travel times', () => {
  const points = [
    { lat: 47.5, lng: -52.7 },
    { lat: 47.6, lng: -52.8 },
  ];
  const cell = (originIndex: number, destinationIndex: number, rest: object) => ({
    originIndex,
    destinationIndex,
    ...rest,
  });
  const summary = { routeSummary: { lengthInMeters: 500, travelTimeInSeconds: 50 } };
  const failed = (code: string) => ({ detailedError: { innerError: { code } } });
  const travelTimes = (data: object[]) =>
    new TomTomMapsProvider('key', respondWith({ data })).computeTravelTimes(points, [points[0]!]);

  it('places each cell by its index and marks unreachable pairs', async () => {
    expect(await travelTimes([cell(1, 0, summary), cell(0, 0, failed('NO_ROUTE_FOUND'))])).toEqual([
      [null],
      [{ distanceM: 500, durationS: 50 }],
    ]);
  });

  it('uses current traffic, except when places are too far apart for it', async () => {
    const optionsFor = async (destination: { lat: number; lng: number }) => {
      const fetchFn = respondWith({ data: [cell(0, 0, summary)] });
      await new TomTomMapsProvider('key', fetchFn).computeTravelTimes([points[0]!], [destination]);
      return JSON.parse(String(fetchFn.mock.calls[0]![1]!.body)).options;
    };
    const acrossTown = await optionsFor(points[1]!);
    expect(acrossTown).toMatchObject({ departAt: 'now', traffic: 'live' });
    const acrossTheIsland = await optionsFor({ lat: 47.6, lng: -59.1 });
    expect(acrossTheIsland).toMatchObject({ departAt: 'any', traffic: 'historical' });
  });

  it('does not report a failed or missing calculation as unreachable', async () => {
    await expect(
      travelTimes([cell(0, 0, summary), cell(1, 0, failed('CELL_TIMEOUT'))]),
    ).rejects.toThrow();
    await expect(travelTimes([cell(0, 0, summary)])).rejects.toThrow('incomplete');
  });
});

describe('addresses', () => {
  const here = { lat: 47.561, lng: -52.712 };
  const found = (type: string, freeformAddress: string) => ({ type, address: { freeformAddress } });
  const house = found('Point Address', "12 Water Street, St. John's NL A1C 1A1");
  const street = found('Street', "Water Street, St. John's NL");
  const findAddress = (...results: unknown[]) =>
    new TomTomMapsProvider('key', respondWith({ results })).findAddress(here);

  it('looks for an address close to the position, with the API that finds places', async () => {
    const fetchFn = respondWith({ results: [house] });
    await new TomTomMapsProvider('key', fetchFn).findAddress(here);
    const url = new URL(String(fetchFn.mock.calls[0]![0]));
    // A key that may search is often not allowed to use the separate Reverse Geocoding API.
    expect(url.origin + url.pathname).toBe(
      'https://api.tomtom.com/search/2/search/47.561000,-52.712000.json',
    );
    expect(Number(url.searchParams.get('radius'))).toBeLessThanOrEqual(250);
  });

  it('prefers an address with a house number, then a street', async () => {
    expect(await findAddress(street, house)).toBe("12 Water Street, St. John's NL A1C 1A1");
    expect(await findAddress(street)).toBe("Water Street, St. John's NL");
  });

  it('gives null where there is no address', async () => {
    expect(await findAddress()).toBeNull();
    expect(await findAddress(found('Street', ' '))).toBeNull();
  });

  it('fails without revealing the key', async () => {
    const provider = new TomTomMapsProvider('secret', respondWith({}, 403));
    const error = await provider.findAddress(here).catch((e: unknown) => e);
    expect(String(error)).toContain('403');
    expect(String(error)).not.toContain('secret');
  });
});
