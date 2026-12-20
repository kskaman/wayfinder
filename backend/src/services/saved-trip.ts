import type { Itinerary } from '@wayfinder/shared';
import type { Conversation } from '../agent/conversation.js';
import type { TripProposal } from '../agent/tools.js';
import { toClockTime } from '../utils/local-time.js';
import type { TripRow } from './trip.service.js';

/** Moves a trip between the form the AI can change and the form that is saved and driven. */

type Stop = TripProposal['stops'][number];

/** Keeps the stops in the order they were planned, unless the user asks for another one. */
const inThisOrder = (stops: Stop[]): TripProposal['order'] =>
  stops
    .slice(1)
    .map((stop, i) => ({ before: stops[i]!.id, after: stop.id, strength: 'must' as const }));

/** The trip that one option stands for: its stops only, each with the place that was picked. */
export function settleTrip(
  trip: TripProposal,
  itinerary: Itinerary,
  conversation: Conversation,
): TripProposal {
  const unused = [...trip.stops];
  const stops = itinerary.stops.slice(0, -1).map(({ label, place }) => {
    const ref = conversation.findRef(place.placeId)!;
    const i = unused.findIndex((stop) => stop.label === label && stop.refs.includes(ref));
    const [stop] = unused.splice(i, 1);
    return { ...stop!, refs: [ref] };
  });
  return { ...trip, stops, order: inThisOrder(stops) };
}

/** Rebuilds a saved trip. Returns null if the places have expired. */
export function resumeTrip(
  trip: TripRow,
  conversation: Conversation,
  timeZone: string,
): TripProposal | null {
  const saved = trip.stops.filter((stop) => stop.kind !== 'origin');
  const stops: Stop[] = [];
  for (const [i, stop] of saved.entries()) {
    const { label, placeId, lat, lng, visitS, optional } = stop;
    if (placeId === null || lat === null || lng === null) return null;
    const ref = conversation.remember({
      placeId,
      // Provider names are not stored, so the user's own word has to do.
      name: label,
      address: '',
      location: { lat, lng },
      kind: 'business',
      openPeriods: null,
      wheelchairAccessibleParking: null,
    });
    stops.push({
      id: `stop_${i + 1}`,
      label,
      category: 'other',
      refs: [ref],
      optional,
      visitMinutes: Math.round(visitS / 60),
      accessibleParking: stop.accessibleParking ?? 'none',
    });
  }
  const end = stops.pop();
  if (!end) return null;
  return {
    startRef: null,
    destination: {
      ref: end.refs[0]!,
      label: end.label,
      accessibleParking: end.accessibleParking,
    },
    stops,
    order: inThisOrder(stops),
    arriveBy: trip.arriveBy && {
      time: toClockTime(trip.arriveBy, timeZone),
      minutesFromNow: null,
      strength: trip.arriveByStrength,
    },
    maxDetour:
      trip.maxDetourMinutes === null
        ? null
        : { minutes: trip.maxDetourMinutes, strength: trip.maxDetourStrength },
    cannotVerify: [],
  };
}

/** What is still ahead of the driver. A drive always begins wherever the driver is now. */
export function withoutVisited(conversation: Conversation, visitedPlaceIds: string[]) {
  const trip = conversation.trip!;
  const left = [...trip.stops];
  const visitedLabels: string[] = [];
  for (const placeId of visitedPlaceIds) {
    const ref = conversation.findRef(placeId);
    const i = left.findIndex((stop) => stop.refs[0] === ref);
    if (i !== -1) visitedLabels.push(left.splice(i, 1)[0]!.label);
  }
  return {
    left: { ...trip, startRef: null, stops: left, order: inThisOrder(left) },
    visitedLabels,
  };
}
