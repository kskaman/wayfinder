import { z } from 'zod';
import { coordinatesSchema, dataSourceSchema } from './common.js';
import { requirementStatusSchema, routeSchema } from './directions.js';
import { placeSchema } from './places.js';

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const planRequestSchema = z.strictObject({
  message: z.string().trim().min(2, 'Tell us where you want to go').max(500),
  start: coordinatesSchema,
  /** The user's own, so "4:30 pm" means their 4:30. For example America/St_Johns. */
  timeZone: z.string().max(60).refine(isTimeZone, 'Unknown time zone'),
  /** Send it back to answer a question or change a plan. */
  conversationId: z.uuid().optional(),
});
export type PlanRequestBody = z.infer<typeof planRequestSchema>;

export const planCheckSchema = z.object({
  constraint: z.enum([
    'visit',
    'order',
    'arrive_by',
    'max_detour',
    'accessible_parking',
    'opening_hours',
  ]),
  strength: z.enum(['must', 'prefer']),
  status: requirementStatusSchema.exclude(['not_required']),
  /** What the user called the stop this is about. Missing when it is about the whole trip. */
  stopLabel: z.string().optional(),
  /** Only for a missed arrive_by or max_detour. */
  overByS: z.number().positive().optional(),
});
export type PlanCheck = z.infer<typeof planCheckSchema>;

export const itinerarySchema = z.object({
  stops: z.array(
    z.object({
      label: z.string(),
      place: placeSchema,
      arriveAt: z.iso.datetime(),
      leaveAt: z.iso.datetime(),
      /** true when the length of the visit is our assumption, not the user's choice. */
      visitAssumed: z.boolean(),
    }),
  ),
  drivingS: z.number(),
  distanceM: z.number(),
  checks: z.array(planCheckSchema),
});
export type Itinerary = z.infer<typeof itinerarySchema>;

const planBase = z.object({
  conversationId: z.uuid(),
  source: dataSourceSchema,
});

const solvedBase = planBase.extend({
  departAt: z.iso.datetime(),
  optionsCompared: z.number().int(),
  /** Wishes that no data can confirm, in the user's words, such as "quiet". */
  cannotVerify: z.array(z.string()),
});

export const planResponseSchema = z.discriminatedUnion('outcome', [
  planBase.extend({
    outcome: z.literal('question'),
    question: z.string(),
    options: z.array(placeSchema),
  }),
  solvedBase.extend({
    outcome: z.literal('planned'),
    itinerary: itinerarySchema,
    route: routeSchema,
    /** The second choice and how much later it would arrive, to explain the first. */
    runnerUp: z.object({ itinerary: itinerarySchema, laterByS: z.number() }).nullable(),
  }),
  solvedBase.extend({
    outcome: z.literal('conflict'),
    /** Each one breaks something the user asked for, as its checks explain. */
    alternatives: z.array(itinerarySchema).min(1),
  }),
]);
export type PlanResponse = z.infer<typeof planResponseSchema>;
