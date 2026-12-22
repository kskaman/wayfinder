import { z } from 'zod';
import { coordinatesSchema, dataSourceSchema } from './common.js';

/** Enough for a day of errands, and it limits what one request can cost. */
export const MAX_STOPS = 5;

export const routeLegSchema = z.object({
  distanceM: z.number().int().nonnegative(),
  durationS: z.number().int().nonnegative(),
});
export type RouteLeg = z.infer<typeof routeLegSchema>;

export const TURN_DIRECTIONS = [
  'left',
  'right',
  'slight_left',
  'slight_right',
  'sharp_left',
  'sharp_right',
  'u_turn',
  'straight',
  'roundabout',
] as const;
export type TurnDirection = (typeof TURN_DIRECTIONS)[number];

export const turnSchema = z.object({
  /** Where the turn is, as a position in `path`. */
  at: z.number().int().nonnegative(),
  direction: z.enum(TURN_DIRECTIONS),
  /** What to do, such as "Turn left onto Queen St". From the maps provider, so shown as text only. */
  text: z.string().min(1).max(200),
});
export type Turn = z.infer<typeof turnSchema>;

export const routeSchema = routeLegSchema.extend({
  /** One leg per stop, in travel order. Driving time only, without time spent at stops. */
  legs: z.array(routeLegSchema).min(1),
  /** The line to draw on the map. */
  path: z.array(coordinatesSchema).min(2),
  /** In travel order. Leaving and arriving are not turns, because the stops are shown already. */
  turns: z.array(turnSchema).max(1_000).optional(),
  /** null means the times do not include current traffic. */
  traffic: z
    .object({
      delayS: z.number().int().nonnegative(),
      /** Parts of the path with slow traffic, as positions in `path`. */
      slowParts: z.array(z.object({ from: z.number().int(), to: z.number().int() })),
    })
    .nullable(),
});
export type Route = z.infer<typeof routeSchema>;

/** Enough to tell two roads apart, and small enough to send. */
export const MAX_ROAD_POINTS = 100;

export const directionsRequestSchema = z
  .strictObject({
    origin: coordinatesSchema,
    /** In travel order. The last one is the destination. */
    stops: z.array(coordinatesSchema).min(1).max(MAX_STOPS),
    /**
     * Keeps to these roads instead of looking for the fastest ones: one line for each stop,
     * taken from a route that this API returned.
     */
    roads: z.array(z.array(coordinatesSchema).min(2).max(MAX_ROAD_POINTS)).optional(),
    /** The way the car is going, in degrees clockwise from north. */
    headingDeg: z.number().int().min(0).max(359).optional(),
  })
  .refine(({ stops, roads }) => !roads || roads.length === stops.length, {
    message: 'Send one road for each stop',
  });
export type DirectionsRequest = z.infer<typeof directionsRequestSchema>;

export const directionsResponseSchema = z.object({
  source: dataSourceSchema,
  route: routeSchema,
});
export type DirectionsResponse = z.infer<typeof directionsResponseSchema>;
