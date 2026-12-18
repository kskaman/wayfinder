import { z } from 'zod';
import { coordinatesSchema, dataSourceSchema } from './common.js';
import { placeSchema } from './places.js';

/** Enough for a day of errands, and it limits what one request can cost. */
export const MAX_STOPS = 5;

export const routeLegSchema = z.object({
  distanceM: z.number().int().nonnegative(),
  durationS: z.number().int().nonnegative(),
});
export type RouteLeg = z.infer<typeof routeLegSchema>;

export const routeSchema = routeLegSchema.extend({
  /** One leg per stop, in travel order. Driving time only, without time spent at stops. */
  legs: z.array(routeLegSchema).min(1),
  /** The line to draw on the map. */
  path: z.array(coordinatesSchema).min(2),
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

export const directionsRequestSchema = z.strictObject({
  origin: coordinatesSchema,
  /** In travel order. The last one is the destination. */
  stops: z
    .array(
      z.strictObject({
        location: coordinatesSchema,
        wheelchairAccessibleParking: placeSchema.shape.wheelchairAccessibleParking,
        accessibleParkingRequired: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(MAX_STOPS),
});
export type DirectionsRequest = z.infer<typeof directionsRequestSchema>;

/**
 * "not_confirmed" means the provider has no data. The stop is allowed, but the user must be
 * told. "not_met" means the provider says there is none.
 */
export const requirementStatusSchema = z.enum(['not_required', 'met', 'not_confirmed', 'not_met']);
export type RequirementStatus = z.infer<typeof requirementStatusSchema>;

export const directionsResponseSchema = z.object({
  source: dataSourceSchema,
  route: routeSchema,
  /** Same order as the stops in the request. */
  stops: z.array(z.object({ accessibleParking: requirementStatusSchema })),
});
export type DirectionsResponse = z.infer<typeof directionsResponseSchema>;
