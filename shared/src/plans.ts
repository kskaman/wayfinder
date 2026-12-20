import { z } from 'zod';
import { apiErrorSchema, coordinatesSchema, dataSourceSchema } from './common.js';
import { MAX_STOPS, routeSchema } from './directions.js';
import { placeSchema } from './places.js';
import { saveTripRequestSchema } from './trips.js';

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** The user's own, so "4:30 pm" means their 4:30. For example America/St_Johns. */
const timeZoneSchema = z.string().max(60).refine(isTimeZone, 'Unknown time zone');

const placeIdSchema = z.string().min(1).max(300);

/** Starts a change to a trip that is being driven. Only the stops still to come can change. */
const driveSchema = z.strictObject({
  tripId: z.uuid(),
  visitedPlaceIds: z.array(placeIdSchema).max(50),
  /** A simulated drive never changes the saved trip, so it names the plan it now follows. */
  basedOn: saveTripRequestSchema.optional(),
});
export type DriveContext = z.infer<typeof driveSchema>;

export const planRequestSchema = z
  .strictObject({
    start: coordinatesSchema,
    timeZone: timeZoneSchema,
    /** Send it back to answer a question or change a plan. */
    conversationId: z.uuid().optional(),
    message: z.string().trim().min(2, 'Tell us where you want to go').max(500).optional(),
    /**
     * A tap on one of the places a question offered. It is sent as an ID because a place
     * name is outside text, and must never be read as something the user said.
     */
    chosenPlaceId: placeIdSchema.optional(),
    drive: driveSchema.optional(),
  })
  .refine((body) => (body.message === undefined) !== (body.chosenPlaceId === undefined), {
    message: 'Send either message or chosenPlaceId',
  })
  .refine((body) => !(body.drive && (body.conversationId || body.chosenPlaceId)), {
    message: 'Send drive with the first message only',
  });
export type PlanRequestBody = z.infer<typeof planRequestSchema>;

/** What the user typed to find the place. This is the name that is stored with the trip. */
const labelSchema = z.string().trim().min(1).max(60);
/** The server has the place from the search, so its details are never taken from the browser. */
const chosenPlaceSchema = z.strictObject({ label: labelSchema, placeId: placeIdSchema });

/** Planning without the AI, from places the user picked in the search. */
export const manualPlanRequestSchema = z.strictObject({
  start: coordinatesSchema,
  destination: chosenPlaceSchema,
  stops: z.array(chosenPlaceSchema).max(MAX_STOPS - 1),
});
export type ManualPlanRequest = z.infer<typeof manualPlanRequestSchema>;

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
  /**
   * "not_confirmed" means the provider has no data. The stop is allowed, but the user must be
   * told. "not_met" means the provider says no.
   */
  status: z.enum(['met', 'not_confirmed', 'not_met']),
  /** What the user called the stop this is about. Missing when it is about the whole trip. */
  stopLabel: z.string().optional(),
  /** Only for a missed arrive_by or max_detour. */
  overByS: z.number().positive().optional(),
});
export type PlanCheck = z.infer<typeof planCheckSchema>;

/** The user needs this and nobody can confirm it, so a notice alone is not enough. */
export const needsAcceptance = ({ constraint, strength, status }: PlanCheck) =>
  constraint === 'accessible_parking' && strength === 'must' && status === 'not_confirmed';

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

export const planOptionSchema = z.object({
  /** Needed to save this option. Every plan gets a new one. */
  planId: z.uuid(),
  itinerary: itinerarySchema,
  route: routeSchema,
});
export type PlanOption = z.infer<typeof planOptionSchema>;

const planBase = z.object({
  conversationId: z.uuid(),
  source: dataSourceSchema,
});

const solvedBase = planBase.extend({
  /** Where the trip starts if the user named a place, such as "from the airport". Else null. */
  startPlace: placeSchema.nullable(),
  departAt: z.iso.datetime(),
  arriveBy: z.iso.datetime().nullable(),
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
    /** The same stops by different roads. The first is the one we suggest. */
    options: z.tuple([planOptionSchema], planOptionSchema),
    /** The second choice and how much later it would arrive, to explain the first. */
    runnerUp: z.object({ itinerary: itinerarySchema, laterByS: z.number() }).nullable(),
  }),
  solvedBase.extend({
    outcome: z.literal('conflict'),
    /** Each one breaks something the user asked for, as its checks explain. */
    options: z.array(planOptionSchema).min(1),
  }),
]);
export type PlanResponse = z.infer<typeof planResponseSchema>;

/** What the server is doing at this moment, reported when it starts and never guessed. */
export const planProgressSchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('understanding') }),
  /** The search words are the model's, so they are shown as plain text. */
  z.object({ step: z.literal('looking_up'), queries: z.array(z.string()).min(1) }),
  z.object({ step: z.literal('choosing') }),
  z.object({ step: z.literal('comparing_routes') }),
]);
export type PlanProgress = z.infer<typeof planProgressSchema>;

/** With this in `Accept`, planning answers with one `PlanEvent` per line while it works. */
export const PLAN_EVENTS_TYPE = 'application/x-ndjson';
export const planEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), progress: planProgressSchema }),
  z.object({ type: z.literal('done'), response: planResponseSchema }),
  /** The status code was already sent by then, so a failure has to be a line too. */
  apiErrorSchema.extend({ type: z.literal('error') }),
]);
export type PlanEvent = z.infer<typeof planEventSchema>;
