import {
  placeSchema,
  type Coordinates,
  type Place,
  type PlaceSearchRequest,
  type Route,
  type RouteLeg,
} from '@wayfinder/shared';
import { z } from 'zod';
import {
  DAY_MS,
  MAPS_TIMEOUT_MS,
  MAX_PLACE_RESULTS,
  PLACE_SEARCH_RADIUS_M,
} from '../../config/constants.js';
import type { MapsProvider } from './maps-provider.js';
import { toGrid, toRoute } from './route-utils.js';

const TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const ROUTE_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MATRIX_URL = 'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix';

// Google bills by the most expensive field requested, so ask only for what is used.
const PLACE_FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.accessibilityOptions',
  'places.businessStatus',
  // Opening hours put a search in Google's dearest tier, with 1,000 free a month.
  'places.currentOpeningHours.periods',
  'places.utcOffsetMinutes',
].join(',');

/** A wall-clock time at the place. Google leaves out values that are zero. */
const pointSchema = z.object({
  date: z.object({ year: z.number(), month: z.number(), day: z.number() }),
  hour: z.number().default(0),
  minute: z.number().default(0),
});

const textSearchSchema = z.object({
  places: z
    .array(
      z.object({
        id: z.string(),
        displayName: z.object({ text: z.string() }),
        formattedAddress: z.string().default(''),
        location: z.object({ latitude: z.number(), longitude: z.number() }),
        /** Only businesses have one. */
        businessStatus: z.string().optional(),
        currentOpeningHours: z
          .object({
            periods: z
              .array(z.object({ open: pointSchema, close: pointSchema.optional() }))
              .default([]),
          })
          .optional(),
        utcOffsetMinutes: z.number().optional(),
        accessibilityOptions: z
          .object({ wheelchairAccessibleParking: z.boolean().optional() })
          .optional(),
      }),
    )
    .default([]),
});

const ROUTE_FIELDS = [
  'routes.legs.distanceMeters',
  'routes.legs.duration',
  'routes.polyline.geoJsonLinestring',
].join(',');
const MATRIX_FIELDS = [
  'originIndex',
  'destinationIndex',
  'status',
  'condition',
  'distanceMeters',
  'duration',
].join(',');

/** Google sends durations as text such as "165s", and leaves out values that are zero. */
const legSchema = z
  .object({
    distanceMeters: z.number().default(0),
    duration: z
      .string()
      .regex(/^\d+(\.\d+)?s$/)
      .default('0s'),
  })
  .transform((leg) => ({
    distanceM: Math.round(leg.distanceMeters),
    durationS: Math.round(Number.parseFloat(leg.duration)),
  }));

const routesSchema = z.object({
  routes: z
    .array(
      z.object({
        legs: z.array(legSchema),
        polyline: z.object({
          geoJsonLinestring: z.object({
            coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())),
          }),
        }),
      }),
    )
    .default([]),
});

const matrixSchema = z.array(
  z
    .object({
      originIndex: z.number().int().default(0),
      destinationIndex: z.number().int().default(0),
      status: z.object({ code: z.number().optional() }).optional(),
      condition: z.enum(['ROUTE_EXISTS', 'ROUTE_NOT_FOUND']).optional(),
    })
    .and(legSchema),
);

function toOpenPeriods({
  currentOpeningHours,
  utcOffsetMinutes,
}: z.infer<typeof textSearchSchema>['places'][number]) {
  if (!currentOpeningHours || utcOffsetMinutes === undefined) return null;
  const toMs = ({ date, hour, minute }: z.infer<typeof pointSchema>) =>
    Date.UTC(date.year, date.month - 1, date.day, hour, minute - utcOffsetMinutes);
  return currentOpeningHours.periods.map(({ open, close }) => ({
    opens: new Date(toMs(open)).toISOString(),
    // No closing time means it never closes. Google only describes the next seven days.
    closes: new Date(close ? toMs(close) : toMs(open) + 7 * DAY_MS).toISOString(),
  }));
}

const toWaypoint = ({ lat, lng }: Coordinates) => ({
  location: { latLng: { latitude: lat, longitude: lng } },
});

export class GoogleMapsProvider implements MapsProvider {
  readonly source = 'google';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async searchPlaces({ query, near }: PlaceSearchRequest): Promise<Place[]> {
    const body = await this.post(TEXT_SEARCH_URL, PLACE_FIELDS, {
      textQuery: query,
      pageSize: MAX_PLACE_RESULTS,
      ...(near && {
        locationBias: {
          circle: {
            center: { latitude: near.lat, longitude: near.lng },
            radius: PLACE_SEARCH_RADIUS_M,
          },
        },
      }),
    });
    const { places } = textSearchSchema.parse(body);
    return places.map((p) =>
      placeSchema.parse({
        placeId: p.id,
        name: p.displayName.text,
        address: p.formattedAddress,
        location: { lat: p.location.latitude, lng: p.location.longitude },
        kind: p.businessStatus ? 'business' : 'address',
        openPeriods: toOpenPeriods(p),
        wheelchairAccessibleParking: p.accessibilityOptions?.wheelchairAccessibleParking ?? null,
      }),
    );
  }

  async computeRoute(points: Coordinates[]): Promise<Route | null> {
    const waypoints = points.map(toWaypoint);
    const body = await this.post(ROUTE_URL, ROUTE_FIELDS, {
      origin: waypoints[0],
      destination: waypoints.at(-1),
      intermediates: waypoints.slice(1, -1),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      polylineEncoding: 'GEO_JSON_LINESTRING',
    });
    // Google answers an impossible trip with success and no routes.
    const route = routesSchema.parse(body).routes[0];
    if (!route) return null;

    return toRoute({
      legs: route.legs,
      path: route.polyline.geoJsonLinestring.coordinates.map(([lng, lat]) => ({ lat, lng })),
      trafficIncluded: true,
      stopCount: points.length - 1,
    });
  }

  async computeTravelTimes(from: Coordinates[], to: Coordinates[]) {
    const body = await this.post(MATRIX_URL, MATRIX_FIELDS, {
      origins: from.map((point) => ({ waypoint: toWaypoint(point) })),
      destinations: to.map((point) => ({ waypoint: toWaypoint(point) })),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_UNAWARE',
    });
    const cells = matrixSchema.parse(body).map((cell) => {
      // A failed calculation must not be mistaken for "no road goes there".
      if (cell.status?.code || !cell.condition) throw new Error('Google could not fill the matrix');
      const { originIndex, destinationIndex, condition, distanceM, durationS } = cell;
      const value: RouteLeg | null =
        condition === 'ROUTE_EXISTS' ? { distanceM, durationS } : null;
      return { from: originIndex, to: destinationIndex, value };
    });
    return toGrid(cells, from.length, to.length);
  }

  private async post(url: string, fieldMask: string, body: unknown): Promise<unknown> {
    const response = await this.fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(MAPS_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Google Maps responded with HTTP ${response.status}`);
    return response.json();
  }
}
