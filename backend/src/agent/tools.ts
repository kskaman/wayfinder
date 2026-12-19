import { MAX_STOPS } from '@wayfinder/shared';
import { z } from 'zod';
import { MAX_PLACE_RESULTS } from '../config/constants.js';
import { STOP_CATEGORIES } from '../planning/stop-duration.js';
import type { AiTool } from '../providers/ai/index.js';

/**
 * Everything the model is allowed to do. It can look places up, propose and ask. It has
 * no tool that saves, deletes or sends anything. Every input is checked against these
 * schemas on our side before it is used.
 */

const query = z.string().trim().min(2).max(100);
/** What both lookups have in common. */
export const lookupInput = z.object({ query });
const ref = z.string().regex(/^p\d+$/);
const label = z.string().trim().min(1).max(60);
const strength = z.enum(['must', 'prefer']);
const accessibleParking = z
  .enum(['must', 'prefer', 'none'])
  .describe('Only if the driver mentioned accessible or wheelchair parking here.');

export const geocodePlaceInput = z.strictObject({
  query: query.describe('A named place or address, such as "Avalon Mall".'),
  role: z.enum(['start', 'stop', 'destination']),
});

export const searchNearbyInput = z.strictObject({
  query: query.describe('A kind of place, such as "pharmacy".'),
  near: z
    .enum(['start', 'destination', 'on_the_way'])
    .describe('Use on_the_way unless the driver says otherwise.'),
});

export const tripProposalInput = z.strictObject({
  startRef: ref
    .nullable()
    .describe('Only if the driver named a start. Otherwise null for their location.'),
  destination: z.strictObject({ ref, label, accessibleParking }),
  stops: z
    .array(
      z.strictObject({
        id: z
          .string()
          .regex(/^[a-z0-9_]{1,20}$/)
          .describe('Short and unique, such as "fuel".'),
        label: label.describe('What the driver called it, such as "gas".'),
        category: z.enum(STOP_CATEGORIES),
        refs: z.array(ref).max(MAX_PLACE_RESULTS),
        optional: z.boolean(),
        visitMinutes: z.number().int().min(0).max(600).nullable().describe('Only if stated.'),
        accessibleParking,
      }),
    )
    // The destination is the last stop of a route.
    .max(MAX_STOPS - 1),
  order: z
    .array(z.strictObject({ before: z.string(), after: z.string(), strength }))
    .max(6)
    .describe('Pairs of stop ids.'),
  arriveBy: z
    .strictObject({
      time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .nullable()
        .describe('24-hour clock, such as "16:30". Null if the driver gave a length of time.'),
      minutesFromNow: z.number().int().min(1).max(1440).nullable(),
      strength,
    })
    .refine((value) => (value.time === null) !== (value.minutesFromNow === null), {
      message: 'Give either time or minutesFromNow',
    })
    .nullable(),
  maxDetour: z
    .strictObject({ minutes: z.number().int().min(0).max(600), strength })
    .nullable()
    .describe('Extra driving time the driver accepts.'),
  cannotVerify: z.array(z.string().trim().min(1).max(80)).max(5),
});
export type TripProposal = z.infer<typeof tripProposalInput>;

export const askUserInput = z.strictObject({
  question: z.string().trim().min(1).max(300),
  optionRefs: z.array(ref).max(MAX_PLACE_RESULTS),
});

export const TOOLS = [
  {
    name: 'geocode_place',
    description: 'Finds a named place or address. Returns up to five matches with refs.',
    input: geocodePlaceInput,
  },
  {
    name: 'search_nearby_places',
    description: 'Finds places of one kind near the trip. Returns up to five with refs.',
    input: searchNearbyInput,
  },
  {
    name: 'propose_trip',
    description: 'Hands the understood trip to the app, which calculates the best route.',
    input: tripProposalInput,
  },
  {
    name: 'ask_user',
    description: 'Asks the driver one question, optionally with places to choose from.',
    input: askUserInput,
  },
] as const satisfies AiTool[];

export type ToolName = (typeof TOOLS)[number]['name'];
export const isToolName = (name: string): name is ToolName =>
  TOOLS.some((tool) => tool.name === name);
