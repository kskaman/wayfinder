import {
  placeSchema,
  type Coordinates,
  type Place,
  type PlaceSearchRequest,
  type Route,
  type TurnDirection,
} from '@wayfinder/shared';
import { z } from 'zod';
import { MAPS_TIMEOUT_MS, MAX_PLACE_RESULTS, MAX_ROUTE_CHOICES } from '../../config/constants.js';
import { straightLineM } from '../../utils/geo.js';
import { fromLocalTime } from '../../utils/local-time.js';
import type { MapsProvider } from './maps-provider.js';
import { toGrid, toRoute } from './route-utils.js';

const SEARCH_URL = 'https://api.tomtom.com/search/2/search';
const ROUTE_URL = 'https://api.tomtom.com/routing/1/calculateRoute';
const MATRIX_URL = 'https://api.tomtom.com/routing/matrix/2';

/**
 * TomTom promises live travel times only for places that fit in a square of 400 km. Places
 * that are all less than 350 km apart always do.
 */
const MAX_LIVE_DISTANCE_M = 350_000;

/** A wall-clock time at the place, such as { date: "2026-12-18", hour: 8, minute: 0 }. */
const timeSchema = z.object({ date: z.iso.date(), hour: z.number(), minute: z.number() });

const searchSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      // Absent when the result is a street or an address instead of a business.
      poi: z
        .object({
          name: z.string(),
          openingHours: z
            .object({
              timeRanges: z.array(z.object({ startTime: timeSchema, endTime: timeSchema })),
            })
            .optional(),
          timeZone: z.object({ ianaId: z.string() }).optional(),
        })
        .optional(),
      address: z.object({ freeformAddress: z.string() }),
      position: z.object({ lat: z.number(), lon: z.number() }),
    }),
  ),
});

/** Results that have a house number. Others name only the street, or only the town. */
const HOUSES = ['Point Address', 'Address Range'];
/** An address further away than this is not where the user is. */
const ADDRESS_RADIUS_M = 250;

const addressesSchema = z.object({
  results: z.array(
    z.object({ type: z.string(), address: z.object({ freeformAddress: z.string() }) }),
  ),
});

/** TomTom reads these as part of a name: "gas" finds Subway restaurants at gas stations. */
const CLEARER_WORDS: Record<string, string> = {
  gas: 'gas station',
  fuel: 'gas station',
  petrol: 'gas station',
  groceries: 'supermarket',
  'grocery store': 'supermarket',
  drugstore: 'pharmacy',
  'drug store': 'pharmacy',
};

/** Both mean the trip is impossible by road, not that TomTom is down. */
const UNREACHABLE = ['NO_ROUTE_FOUND', 'MAP_MATCHING_FAILURE'];

const summarySchema = z
  .object({ lengthInMeters: z.number(), travelTimeInSeconds: z.number() })
  .transform((s) => ({
    distanceM: Math.round(s.lengthInMeters),
    durationS: Math.round(s.travelTimeInSeconds),
  }));

const routesSchema = z.object({
  routes: z
    .array(
      z.object({
        legs: z.array(
          z.object({
            summary: summarySchema,
            points: z.array(z.object({ latitude: z.number(), longitude: z.number() })),
          }),
        ),
        summary: z.object({ trafficDelayInSeconds: z.number().default(0) }),
        /** Only traffic sections are requested. The indexes count through the points of all legs. */
        sections: z
          .array(z.object({ startPointIndex: z.number().int(), endPointIndex: z.number().int() }))
          .default([]),
        /** `pointIndex` counts through the points of all legs too. */
        guidance: z
          .object({
            instructions: z.array(
              z.object({
                pointIndex: z.number().int().nonnegative(),
                maneuver: z.string(),
                message: z.string().default(''),
              }),
            ),
          })
          .optional(),
      }),
    )
    .min(1),
});

/**
 * TomTom's maneuvers as the few directions the app shows. Leaving, arriving and reaching a stop
 * are left out, because the drive already shows the stops. An unknown maneuver is left out too.
 */
const DIRECTIONS: Partial<Record<string, TurnDirection>> = {
  STRAIGHT: 'straight',
  FOLLOW: 'straight',
  ENTER_MOTORWAY: 'straight',
  ENTER_FREEWAY: 'straight',
  ENTER_HIGHWAY: 'straight',
  SWITCH_MAIN_ROAD: 'straight',
  SWITCH_PARALLEL_ROAD: 'straight',
  TAKE_FERRY: 'straight',
  TURN_LEFT: 'left',
  TURN_RIGHT: 'right',
  KEEP_LEFT: 'slight_left',
  BEAR_LEFT: 'slight_left',
  MOTORWAY_EXIT_LEFT: 'slight_left',
  KEEP_RIGHT: 'slight_right',
  BEAR_RIGHT: 'slight_right',
  MOTORWAY_EXIT_RIGHT: 'slight_right',
  TAKE_EXIT: 'slight_right',
  ENTRANCE_RAMP: 'slight_right',
  SHARP_LEFT: 'sharp_left',
  SHARP_RIGHT: 'sharp_right',
  MAKE_UTURN: 'u_turn',
  TRY_MAKE_UTURN: 'u_turn',
  ROUNDABOUT_BACK: 'u_turn',
  ROUNDABOUT_CROSS: 'roundabout',
  ROUNDABOUT_LEFT: 'roundabout',
  ROUNDABOUT_RIGHT: 'roundabout',
};

type Instruction = { pointIndex: number; maneuver: string; message: string };

const toTurns = (instructions: Instruction[] = []) =>
  instructions.flatMap(({ pointIndex, maneuver, message }) => {
    const direction = DIRECTIONS[maneuver];
    const text = message.trim().slice(0, 200);
    return direction && text ? [{ at: pointIndex, direction, text }] : [];
  });

const routeErrorSchema = z.object({ detailedError: z.object({ code: z.string() }) });

const matrixSchema = z.object({
  data: z.array(
    z.object({
      originIndex: z.number().int(),
      destinationIndex: z.number().int(),
      routeSummary: summarySchema.optional(),
      detailedError: z.object({ innerError: z.object({ code: z.string() }).optional() }).optional(),
    }),
  ),
});

function toOpenPeriods(poi: z.infer<typeof searchSchema>['results'][number]['poi']) {
  if (!poi?.openingHours || !poi.timeZone) return null;
  const { ianaId } = poi.timeZone;
  const toIso = ({ date, hour, minute }: z.infer<typeof timeSchema>) => {
    const [year, month, day] = date.split('-').map(Number) as [number, number, number];
    return fromLocalTime({ year, month, day, hour, minute }, ianaId).toISOString();
  };
  return poi.openingHours.timeRanges.map(({ startTime, endTime }) => ({
    opens: toIso(startTime),
    closes: toIso(endTime),
  }));
}

const toLatLong = ({ lat, lng }: Coordinates) => ({ latitude: lat, longitude: lng });
const toPoint = (location: Coordinates) => ({ point: toLatLong(location) });

/** Asks for the route along these roads. Each road ends at a stop, except the last one. */
function keepTo(roads: Coordinates[][]) {
  const stopIndexes = roads
    .slice(0, -1)
    .map((_, i) => roads.slice(0, i + 1).reduce((sum, road) => sum + road.length, 0) - 1);
  return {
    supportingPoints: roads.flat().map(toLatLong),
    ...(stopIndexes.length && {
      pointWaypoints: stopIndexes.map((supportingPointIndex) => ({
        waypointSourceType: 'USER_DEFINED',
        supportingPointIndex,
      })),
    }),
  };
}

export class TomTomMapsProvider implements MapsProvider {
  readonly source = 'tomtom';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async searchPlaces({ query, near }: PlaceSearchRequest): Promise<Place[]> {
    // TomTom takes the key in the URL, so the URL must never be logged or put in an error.
    const words = CLEARER_WORDS[query.toLowerCase()] ?? query;
    const url = new URL(`${SEARCH_URL}/${encodeURIComponent(words)}.json`);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('limit', String(MAX_PLACE_RESULTS));
    url.searchParams.set('openingHours', 'nextSevenDays');
    url.searchParams.set('timeZone', 'iana');
    if (near) {
      // Without a radius this ranks nearby places first but still allows distant ones.
      url.searchParams.set('lat', String(near.lat));
      url.searchParams.set('lon', String(near.lng));
    }

    const response = await this.fetchFn(url, { signal: AbortSignal.timeout(MAPS_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`TomTom Search responded with HTTP ${response.status}`);

    const { results } = searchSchema.parse(await response.json());
    return results.map(({ id, poi, address, position }) =>
      placeSchema.parse({
        placeId: id,
        name: poi?.name ?? address.freeformAddress,
        address: poi ? address.freeformAddress : '',
        location: { lat: position.lat, lng: position.lon },
        kind: poi ? 'business' : 'address',
        openPeriods: toOpenPeriods(poi),
        // This search does not report accessibility, so it is unknown, not "no".
        wheelchairAccessibleParking: null,
      }),
    );
  }

  async computeRoute(
    points: Coordinates[],
    roads?: Coordinates[][],
    headingDeg?: number,
  ): Promise<Route | null> {
    const [route] = await this.requestRoutes(points, { roads, headingDeg });
    return route ?? null;
  }

  computeRoutes(points: Coordinates[]): Promise<Route[]> {
    return this.requestRoutes(points, { alternatives: MAX_ROUTE_CHOICES - 1 });
  }

  private async requestRoutes(
    points: Coordinates[],
    {
      alternatives = 0,
      roads,
      headingDeg,
    }: { alternatives?: number; roads?: Coordinates[][]; headingDeg?: number },
  ): Promise<Route[]> {
    // With roads to keep to, TomTom wants the stops as positions along them.
    const ends = roads ? [points[0]!, points.at(-1)!] : points;
    // Fixed decimals, because a tiny number would otherwise be written as 1e-7.
    const locations = ends.map(({ lat, lng }) => `${lat.toFixed(6)},${lng.toFixed(6)}`).join(':');
    const url = new URL(`${ROUTE_URL}/${locations}/json`);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('traffic', 'true');
    url.searchParams.set('travelMode', 'car');
    url.searchParams.set('sectionType', 'traffic');
    // Where to turn, for the heads-up while driving. It comes in the same request, at no extra cost.
    url.searchParams.set('instructionsType', 'text');
    url.searchParams.set('language', 'en-US');
    if (alternatives) url.searchParams.set('maxAlternatives', String(alternatives));
    // Without it, the shortest way after a wrong turn often begins with a U-turn. Roads to keep to
    // already say which way to go.
    if (headingDeg !== undefined && !roads) {
      url.searchParams.set('vehicleHeading', String(headingDeg));
    }

    const response = await this.fetchFn(url, {
      ...(roads && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(keepTo(roads)),
      }),
      signal: AbortSignal.timeout(MAPS_TIMEOUT_MS),
    });
    if (!response.ok) {
      const error = routeErrorSchema.safeParse(await response.json().catch(() => null));
      if (error.success && UNREACHABLE.includes(error.data.detailedError.code)) return [];
      throw new Error(`TomTom Routing responded with HTTP ${response.status}`);
    }

    const { routes } = routesSchema.parse(await response.json());
    return routes.map(({ legs, summary, sections, guidance }) =>
      toRoute({
        turns: toTurns(guidance?.instructions),
        legs: legs.map((leg) => leg.summary),
        path: legs.flatMap((leg) =>
          leg.points.map(({ latitude, longitude }) => ({ lat: latitude, lng: longitude })),
        ),
        traffic: {
          delayS: Math.round(summary.trafficDelayInSeconds),
          slowParts: sections.map(({ startPointIndex, endPointIndex }) => ({
            from: startPointIndex,
            to: endPointIndex,
          })),
        },
        stopCount: points.length - 1,
      }),
    );
  }

  async computeTravelTimes(from: Coordinates[], to: Coordinates[]) {
    const url = new URL(MATRIX_URL);
    url.searchParams.set('key', this.apiKey);
    const places = [...from, ...to];
    const isLive = places.every((a) =>
      places.every((b) => straightLineM(a, b) < MAX_LIVE_DISTANCE_M),
    );

    const response = await this.fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origins: from.map(toPoint),
        destinations: to.map(toPoint),
        options: {
          departAt: isLive ? 'now' : 'any',
          traffic: isLive ? 'live' : 'historical',
          routeType: 'fastest',
          travelMode: 'car',
        },
      }),
      signal: AbortSignal.timeout(MAPS_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`TomTom Matrix responded with HTTP ${response.status}`);

    const cells = matrixSchema.parse(await response.json()).data.map((cell) => {
      const errorCode = cell.detailedError?.innerError?.code;
      // A failed calculation must not be mistaken for "no road goes there".
      if (!cell.routeSummary && !UNREACHABLE.includes(errorCode ?? '')) {
        throw new Error('TomTom could not fill the matrix');
      }
      return {
        from: cell.originIndex,
        to: cell.destinationIndex,
        value: cell.routeSummary ?? null,
      };
    });
    return toGrid(cells, from.length, to.length);
  }

  /**
   * A search for coordinates alone finds the addresses closest to them. It needs no access to
   * TomTom's separate Reverse Geocoding API, which a key that may search often does not have.
   */
  async findAddress({ lat, lng }: Coordinates): Promise<string | null> {
    const url = new URL(`${SEARCH_URL}/${lat.toFixed(6)},${lng.toFixed(6)}.json`);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('idxSet', 'PAD,Addr,Str');
    url.searchParams.set('radius', String(ADDRESS_RADIUS_M));

    const response = await this.fetchFn(url, { signal: AbortSignal.timeout(MAPS_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`TomTom address search responded with HTTP ${response.status}`);
    }

    const { results } = addressesSchema.parse(await response.json());
    const found = results.find(({ type }) => HOUSES.includes(type)) ?? results[0];
    return found?.address.freeformAddress.trim() || null;
  }
}
