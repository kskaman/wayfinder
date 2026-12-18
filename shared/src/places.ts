import { z } from 'zod';
import { coordinatesSchema, dataSourceSchema } from './common.js';

export const openPeriodSchema = z.object({ opens: z.iso.datetime(), closes: z.iso.datetime() });
export type OpenPeriod = z.infer<typeof openPeriodSchema>;

export const placeSchema = z.object({
  placeId: z.string().min(1),
  name: z.string().min(1),
  address: z.string(),
  location: coordinatesSchema,
  /** An address is a street or building. Opening hours do not apply to it. */
  kind: z.enum(['business', 'address']),
  /** The next few days. null means the provider does not say, not that it is closed. */
  openPeriods: z.array(openPeriodSchema).nullable(),
  /** null means the provider does not say. It must never be shown as "no". */
  wheelchairAccessibleParking: z.boolean().nullable(),
});
export type Place = z.infer<typeof placeSchema>;

export const placeSearchRequestSchema = z.strictObject({
  query: z.string().trim().min(2, 'Enter at least 2 characters').max(200),
  near: coordinatesSchema.optional(),
});
export type PlaceSearchRequest = z.infer<typeof placeSearchRequestSchema>;

export const placeSearchResponseSchema = z.object({
  source: dataSourceSchema,
  places: z.array(placeSchema),
});
export type PlaceSearchResponse = z.infer<typeof placeSearchResponseSchema>;
