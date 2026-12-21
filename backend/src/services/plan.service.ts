import { randomUUID } from 'node:crypto';
import {
  movesDeadlineLater,
  needsAcceptance,
  type Coordinates,
  type DataSource,
  type DriveContext,
  type Itinerary,
  type ManualPlanRequest,
  type Place,
  type PlanCheck,
  type PlanOption,
  type PlanProgress,
  type PlanRequestBody,
  type PlanResponse,
  type SaveTripRequest,
  type Trip,
} from '@wayfinder/shared';
import { ConversationStore, type Conversation } from '../agent/conversation.js';
import type { TripAgent } from '../agent/trip-agent.js';
import type { TripProposal } from '../agent/tools.js';
import { PLACES_TTL_MS, DAY_MS, MINUTE_MS } from '../config/constants.js';
import { evaluationEventModel, type EvaluationEvent } from '../models/evaluation-event.model.js';
import { tripModel } from '../models/trip.model.js';
import type { Plan } from '../planning/optimizer.js';
import { estimateStopDuration } from '../planning/stop-duration.js';
import { AppError } from '../utils/app-error.js';
import { fromLocalTime, toClockTime, toLocalTime } from '../utils/local-time.js';
import { logger } from '../utils/logger.js';
import type { PlaceService } from './place.service.js';
import { resumeTrip, settleTrip, withoutVisited } from './saved-trip.js';
import { toTrip, tripNotFound } from './trip.service.js';
import type { PlanRequest, RoutedPlan, TripPlannerService } from './trip-planner.service.js';

/** Can never be the id of a stop, because those have no capital letters. */
const DESTINATION_ID = 'DESTINATION';
/** "By 00:30", said at 23:50, means tomorrow. "By 16:30", said at 17:00, is too late. */
const NEXT_DAY_WITHIN_MS = DAY_MS / 4;

type PlanServiceOptions = {
  /** The evaluation fixes the clock and collects the measurements itself. */
  now?: () => Date;
  storeEvents?: (events: EvaluationEvent[]) => Promise<void>;
};

/** Turns a message into a checked plan. Nothing is saved until the user confirms it. */
export class PlanService {
  private readonly conversations = new ConversationStore();
  private readonly now: () => Date;
  private readonly storeEvents: (events: EvaluationEvent[]) => Promise<void>;

  constructor(
    private readonly agent: TripAgent | null,
    private readonly planner: TripPlannerService,
    private readonly places: PlaceService,
    private readonly source: DataSource,
    { now, storeEvents }: PlanServiceOptions = {},
  ) {
    this.now = now ?? (() => new Date());
    this.storeEvents = storeEvents ?? evaluationEventModel.addMany;
  }

  async plan(
    userId: string,
    body: PlanRequestBody,
    traceId: string,
    onProgress: (progress: PlanProgress) => void = () => {},
  ): Promise<PlanResponse> {
    if (!this.agent) {
      throw new AppError(
        'AI_UNAVAILABLE',
        'Planning by text is switched off. You can choose the places yourself.',
      );
    }
    const conversation = await this.openConversation(userId, body);
    const message = body.message ?? describeChoice(conversation, body.chosenPlaceId!);
    const now = this.now();
    const events: EvaluationEvent[] = [];
    try {
      const decision = await this.agent.run({
        conversation,
        message,
        localTime: describeLocalTime(now, body.timeZone),
        record: (event) => events.push({ ...event, traceId }),
        onProgress,
      });
      if (decision.type === 'ask') {
        return this.ask(conversation, message, decision.question, decision.options);
      }
      onProgress({ step: 'comparing_routes' });
      return await this.solve(conversation, message, decision.proposal, now, body.timeZone);
    } finally {
      // Measurements must never be the reason that a plan fails.
      void this.storeEvents(events).catch((err: unknown) =>
        logger.error({ err }, 'Could not store evaluation events'),
      );
    }
  }

  /** The way to plan when the AI is down, or when the user prefers it. */
  async planManually(userId: string, body: ManualPlanRequest): Promise<PlanResponse> {
    const conversation = this.conversations.create(userId, body.start);
    const toRef = (placeId: string) =>
      conversation.remember(this.places.findForUser(userId, placeId));
    const proposal: TripProposal = {
      startRef: null,
      destination: {
        ref: toRef(body.destination.placeId),
        label: body.destination.label,
        accessibleParking: 'none',
      },
      stops: body.stops.map(({ label, placeId }, i) => ({
        id: `stop_${i + 1}`,
        label,
        category: 'other',
        refs: [toRef(placeId)],
        optional: false,
        visitMinutes: null,
        accessibleParking: 'none',
      })),
      order: [],
      arriveBy: null,
      maxDetour: null,
      cannotVerify: [],
    };
    return this.solve(conversation, 'Chose the places by hand.', proposal, this.now(), 'UTC');
  }

  /** Saves a plan the user has seen. Safe to repeat: the same plan is only saved once. */
  async confirm(userId: string, request: SaveTripRequest): Promise<Trip> {
    const saved = await tripModel.findByPlan(userId, request.planId);
    if (saved) return toTrip(saved);
    const changedTripId = this.savedTo(userId, request);
    if (changedTripId) {
      const changed = await tripModel.findById(userId, changedTripId);
      if (!changed) throw outOfDate();
      return toTrip(changed);
    }

    const { conversation, plan, stops, startPlace } = this.findOffer(userId, request);
    const startLabel =
      startPlace?.name ??
      request.startLabel ??
      (await this.places.findAddress(conversation.start)) ??
      'Your location';
    const trip = await tripModel.create(userId, plan, [
      // The history shows where the trip started, but its coordinates are not stored.
      { position: 0, kind: 'origin', label: startLabel },
      ...stops.map((stop, i) => ({ ...stop, position: i + 1 })),
    ]);
    conversation.savedPlans.set(request.planId, trip.id);
    return toTrip(trip);
  }

  /** Puts an accepted change into the trip being driven. Visited stops stay as they are. */
  async confirmChange(userId: string, tripId: string, request: SaveTripRequest): Promise<Trip> {
    const trip = await tripModel.findById(userId, tripId);
    if (!trip) throw tripNotFound();
    // A late repeat must not undo a change that came after it.
    if (trip.planId === request.planId || this.savedTo(userId, request) === tripId) {
      return toTrip(trip);
    }

    const { conversation, plan, stops } = this.findOffer(userId, request);
    if (conversation.drive?.tripId !== tripId) throw outOfDate();
    if (!request.acceptsNewDeadline && movesDeadlineLater(trip.arriveBy, plan.arriveBy)) {
      throw new AppError(
        'CONFLICT',
        'This change moves your arrival deadline later, or removes it. Please accept that first.',
      );
    }
    const visited = conversation.drive.visitedLabels.length;
    await tripModel.replaceStops(
      userId,
      tripId,
      plan,
      stops.map((stop, i) => ({ ...stop, position: visited + i + 1 })),
    );
    const changed = await tripModel.findByPlan(userId, request.planId);
    if (!changed) {
      throw new AppError(
        'CONFLICT',
        'A trip can only change while it is being driven, and only in stops that are not done.',
      );
    }
    conversation.savedPlans.set(request.planId, tripId);
    return toTrip(changed);
  }

  /** The trip a plan is already in. Repeating a save or an accept must never apply it again. */
  private savedTo(userId: string, { conversationId, planId }: SaveTripRequest) {
    return this.conversations.find(userId, conversationId)?.savedPlans.get(planId);
  }

  /** Only a plan from the latest answer can be confirmed, and only by the user it was made for. */
  private findOffer(
    userId: string,
    { conversationId, planId, acceptsUnconfirmed }: SaveTripRequest,
  ) {
    const conversation = this.conversations.find(userId, conversationId);
    const option = conversation?.offer?.options.find((offered) => offered.planId === planId);
    const settled = conversation?.settledTrips.get(planId);
    if (!conversation?.offer || !option || !settled) throw outOfDate();
    if (!acceptsUnconfirmed && option.itinerary.checks.some(needsAcceptance)) {
      throw new AppError(
        'CONFLICT',
        'Accessible parking that you need is not confirmed. Please accept that first.',
      );
    }

    const { arriveBy } = conversation.offer;
    const coordinatesExpireAt = new Date(Date.now() + PLACES_TTL_MS);
    const requested = [...settled.stops, { ...settled.destination, optional: false }];
    const stops = option.itinerary.stops.map(({ label, place, arriveAt, leaveAt }, i) => {
      const { optional, accessibleParking } = requested[i]!;
      return {
        kind: i === requested.length - 1 ? ('destination' as const) : ('waypoint' as const),
        label,
        placeId: place.placeId,
        placeSource: this.source,
        visitS: Math.round((Date.parse(leaveAt) - Date.parse(arriveAt)) / 1000),
        optional,
        accessibleParking: accessibleParking === 'none' ? null : accessibleParking,
        ...place.location,
        coordinatesExpireAt,
      };
    });
    const plan = {
      planId,
      arriveBy,
      arriveByStrength: settled.arriveBy?.strength,
      maxDetourMinutes: settled.maxDetour?.minutes ?? null,
      maxDetourStrength: settled.maxDetour?.strength,
    };
    const startPlace = settled.startRef ? conversation.find(settled.startRef) : undefined;
    return { conversation, plan, stops, startPlace };
  }

  /** Opens what is left of a trip, so that the user can change it on the road. */
  private async openDrive(
    userId: string,
    start: Coordinates,
    timeZone: string,
    drive: DriveContext,
  ): Promise<Conversation> {
    const trip = await tripModel.findById(userId, drive.tripId);
    if (!trip) throw tripNotFound();

    const { basedOn } = drive;
    let conversation: Conversation;
    if (basedOn) {
      const found = this.conversations.find(userId, basedOn.conversationId);
      const settled = found?.settledTrips.get(basedOn.planId);
      if (!found || !settled) throw outOfDate();
      conversation = found;
      conversation.trip = settled;
    } else {
      conversation = this.conversations.create(userId, start);
      conversation.trip = resumeTrip(trip, conversation, timeZone);
    }
    if (!conversation.trip) {
      throw new AppError('NOT_FOUND', 'The places of this trip are no longer stored.');
    }
    // Both lists run from the first stop on, so the longer one has every stop that is over.
    const done = trip.stops.filter((stop) => stop.done).map((stop) => stop.placeId!);
    const { visitedPlaceIds } = drive;
    const { left, visitedLabels } = withoutVisited(
      conversation,
      done.length > visitedPlaceIds.length ? done : visitedPlaceIds,
    );
    conversation.trip = left;
    conversation.drive = { ...drive, visitedLabels };
    conversation.start = start;
    return conversation;
  }

  private async openConversation(
    userId: string,
    { conversationId, start, timeZone, drive }: PlanRequestBody,
  ) {
    if (drive) return this.openDrive(userId, start, timeZone, drive);
    if (!conversationId) return this.conversations.create(userId, start);
    const conversation = this.conversations.find(userId, conversationId);
    if (!conversation)
      throw new AppError('NOT_FOUND', 'That plan has expired. Please start again.');
    conversation.start = start;
    return conversation;
  }

  private ask(
    conversation: Conversation,
    message: string,
    question: string,
    options: Place[] = [],
  ): PlanResponse {
    conversation.turns.push({ driver: message, app: question });
    const { id: conversationId } = conversation;
    return { outcome: 'question', conversationId, source: this.source, question, options };
  }

  private async solve(
    conversation: Conversation,
    message: string,
    proposal: TripProposal,
    departAt: Date,
    timeZone: string,
  ): Promise<PlanResponse> {
    const deadline = proposal.arriveBy && toDeadline(proposal.arriveBy, departAt, timeZone);
    if (deadline && deadline <= departAt) {
      const question = `${proposal.arriveBy!.time} has already passed today. When do you need to arrive?`;
      return this.ask(conversation, message, question);
    }

    const request = toPlanRequest(proposal, conversation, departAt, deadline);
    const result = await this.planner.plan(request);

    conversation.trip = deadline ? withClockTime(proposal, deadline, timeZone) : proposal;
    conversation.turns.push({ driver: message, app: 'Proposed the current trip.' });

    const { trip } = conversation;
    const toOption = ({ plan, route }: RoutedPlan) => {
      const option = { planId: randomUUID(), itinerary: toItinerary(plan), route };
      conversation.settledTrips.set(
        option.planId,
        settleTrip(trip, option.itinerary, conversation),
      );
      return option;
    };
    const toItinerary = createItineraryMapper(proposal, conversation, departAt);
    const common = {
      conversationId: conversation.id,
      source: this.source,
      startPlace: proposal.startRef ? conversation.find(proposal.startRef)! : null,
      departAt: departAt.toISOString(),
      arriveBy: deadline?.toISOString() ?? null,
      optionsCompared: result.optionsCompared,
      cannotVerify: proposal.cannotVerify,
    };
    if (result.outcome === 'conflict') {
      const options = result.options.map(toOption);
      conversation.offer = { options, arriveBy: deadline };
      return { ...common, outcome: 'conflict', options };
    }
    const [best, ...others] = result.options;
    const options: [PlanOption, ...PlanOption[]] = [toOption(best), ...others.map(toOption)];
    const { runnerUp } = result;
    conversation.offer = { options, arriveBy: deadline };
    return {
      ...common,
      outcome: 'planned',
      options,
      runnerUp: runnerUp && {
        itinerary: toItinerary(runnerUp.plan),
        laterByS: runnerUp.laterByS,
      },
    };
  }
}

/** Uses our own ref instead of the place's name, which is text from outside. */
function describeChoice(conversation: Conversation, placeId: string) {
  const ref = conversation.findRef(placeId);
  if (!ref) throw new AppError('NOT_FOUND', 'That place is not one of the choices.');
  return `I choose ${ref}.`;
}

const outOfDate = () =>
  new AppError('NOT_FOUND', 'That plan is out of date. Please plan the trip again.');

type ArriveBy = NonNullable<TripProposal['arriveBy']>;

/** The model copies what was said. Working out the moment that means is done here. */
export function toDeadline({ time, minutesFromNow }: ArriveBy, now: Date, timeZone: string): Date {
  if (time === null) return new Date(now.getTime() + minutesFromNow! * MINUTE_MS);
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const today = fromLocalTime({ ...toLocalTime(now, timeZone), hour, minute }, timeZone);
  if (today > now) return today;
  const tomorrow = new Date(today.getTime() + DAY_MS);
  return tomorrow.getTime() - now.getTime() < NEXT_DAY_WITHIN_MS ? tomorrow : today;
}

/** "In 20 minutes" must not start counting again when the user changes the trip later. */
function withClockTime(proposal: TripProposal, deadline: Date, timeZone: string): TripProposal {
  const time = toClockTime(deadline, timeZone);
  return { ...proposal, arriveBy: { ...proposal.arriveBy!, time, minutesFromNow: null } };
}

function describeLocalTime(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
}

function toPlanRequest(
  { startRef, destination, stops, order, arriveBy, maxDetour }: TripProposal,
  conversation: Conversation,
  departAt: Date,
  deadline: Date | null,
): PlanRequest {
  // The agent has already checked that every ref exists.
  const find = (ref: string) => conversation.find(ref)!;
  const toStrength = (wish: 'must' | 'prefer' | 'none') => (wish === 'none' ? undefined : wish);
  return {
    origin: startRef ? find(startRef).location : conversation.start,
    departAt,
    waypoints: stops.map((stop) => ({
      id: stop.id,
      strength: stop.optional ? 'prefer' : 'must',
      visitS: estimateStopDuration(stop.category, stop.visitMinutes).seconds,
      accessibleParking: toStrength(stop.accessibleParking),
      candidates: stop.refs.map(find),
    })),
    destination: {
      id: DESTINATION_ID,
      place: find(destination.ref),
      accessibleParking: toStrength(destination.accessibleParking),
    },
    order,
    arriveBy: deadline && arriveBy ? { time: deadline, strength: arriveBy.strength } : undefined,
    maxDetour: maxDetour
      ? { seconds: maxDetour.minutes * 60, strength: maxDetour.strength }
      : undefined,
  };
}

/** Puts real names and clock times back onto the optimizer's bare numbers. */
function createItineraryMapper(
  { stops, destination }: TripProposal,
  conversation: Conversation,
  departAt: Date,
) {
  const requested = new Map(stops.map((stop) => [stop.id, stop]));
  const placesById = new Map(conversation.knownPlaces().map(([, place]) => [place.placeId, place]));
  const labelOf = (stopId: string) => requested.get(stopId)?.label ?? destination.label;
  const toIso = (seconds: number) => new Date(departAt.getTime() + seconds * 1000).toISOString();

  return (plan: Plan): Itinerary => ({
    stops: plan.stops.map(({ stopId, placeId, arriveS, leaveS }) => ({
      label: labelOf(stopId),
      place: placesById.get(placeId)!,
      arriveAt: toIso(arriveS),
      leaveAt: toIso(leaveS),
      visitAssumed: requested.get(stopId)?.visitMinutes === null,
    })),
    drivingS: plan.drivingS,
    distanceM: plan.distanceM,
    checks: plan.checks.map(({ constraint, strength, status, stopId, overByS }): PlanCheck => ({
      constraint,
      strength,
      status,
      ...(stopId && { stopLabel: labelOf(stopId) }),
      ...(overByS && { overByS }),
    })),
  });
}
