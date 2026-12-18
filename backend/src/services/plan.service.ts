import { randomUUID } from 'node:crypto';
import type {
  DataSource,
  Itinerary,
  ManualPlanRequest,
  Place,
  PlanCheck,
  PlanRequestBody,
  PlanResponse,
  SaveTripRequest,
  Trip,
} from '@wayfinder/shared';
import { ConversationStore, type Conversation } from '../agent/conversation.js';
import type { TripAgent } from '../agent/trip-agent.js';
import type { TripProposal } from '../agent/tools.js';
import { COORDINATES_TTL_MS, DAY_MS, MINUTE_MS } from '../config/constants.js';
import { evaluationEventModel, type EvaluationEvent } from '../models/evaluation-event.model.js';
import { tripModel } from '../models/trip.model.js';
import type { Plan } from '../planning/optimizer.js';
import { estimateStopDuration } from '../planning/stop-duration.js';
import { AppError } from '../utils/app-error.js';
import { fromLocalTime, toLocalTime } from '../utils/local-time.js';
import { logger } from '../utils/logger.js';
import { toTrip } from './trip.service.js';
import type { PlanRequest, RoutedPlan, TripPlannerService } from './trip-planner.service.js';

const DESTINATION_ID = 'destination';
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
    private readonly source: DataSource,
    { now, storeEvents }: PlanServiceOptions = {},
  ) {
    this.now = now ?? (() => new Date());
    this.storeEvents = storeEvents ?? evaluationEventModel.addMany;
  }

  async plan(userId: string, body: PlanRequestBody, traceId: string): Promise<PlanResponse> {
    if (!this.agent) {
      throw new AppError(
        'AI_UNAVAILABLE',
        'Planning by text is switched off. You can choose the places yourself.',
      );
    }
    const conversation = this.openConversation(userId, body);
    const message = body.message ?? describeChoice(conversation, body.chosenPlaceId!);
    const now = this.now();
    const events: EvaluationEvent[] = [];
    try {
      const decision = await this.agent.run({
        conversation,
        message,
        localTime: describeLocalTime(now, body.timeZone),
        record: (event) => events.push({ ...event, traceId }),
      });
      if (decision.type === 'ask') {
        return this.ask(conversation, message, decision.question, decision.options);
      }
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
    const proposal: TripProposal = {
      startRef: null,
      destination: {
        ref: conversation.remember(body.destination.place),
        label: body.destination.label,
        accessibleParking: 'none',
      },
      stops: body.stops.map(({ label, place }, i) => ({
        id: `stop_${i + 1}`,
        label,
        category: 'other',
        refs: [conversation.remember(place)],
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
  async confirm(userId: string, { conversationId, planId }: SaveTripRequest): Promise<Trip> {
    const saved = await tripModel.findByPlan(userId, planId);
    if (saved) return toTrip(saved);

    const offer = this.conversations.find(userId, conversationId)?.offer;
    const itinerary = offer?.options.find((option) => option.planId === planId)?.itinerary;
    if (!offer || !itinerary) {
      throw new AppError('NOT_FOUND', 'That plan is out of date. Please plan the trip again.');
    }
    const coordinatesExpireAt = new Date(Date.now() + COORDINATES_TTL_MS);
    const trip = await tripModel.create(userId, { planId, arriveBy: offer.arriveBy }, [
      // Where the user was is not needed later, so it is not stored.
      { position: 0, kind: 'origin', label: 'Start' },
      ...itinerary.stops.map(({ label, place, arriveAt, leaveAt }, i) => ({
        position: i + 1,
        kind: i === itinerary.stops.length - 1 ? ('destination' as const) : ('waypoint' as const),
        label,
        placeId: place.placeId,
        placeSource: this.source,
        visitS: Math.round((Date.parse(leaveAt) - Date.parse(arriveAt)) / 1000),
        ...place.location,
        coordinatesExpireAt,
      })),
    ]);
    return toTrip(trip);
  }

  private openConversation(userId: string, { conversationId, start }: PlanRequestBody) {
    if (!conversationId) return this.conversations.create(userId, start);
    const conversation = this.conversations.find(userId, conversationId);
    if (!conversation) throw new AppError('NOT_FOUND', 'That plan has expired. Please start again.');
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

    const toOption = ({ plan, route }: RoutedPlan) => ({
      planId: randomUUID(),
      itinerary: toItinerary(plan),
      route,
    });
    const toItinerary = createItineraryMapper(proposal, conversation, departAt);
    const common = {
      conversationId: conversation.id,
      source: this.source,
      departAt: departAt.toISOString(),
      optionsCompared: result.optionsCompared,
      cannotVerify: proposal.cannotVerify,
    };
    if (result.outcome === 'conflict') {
      const options = result.options.map(toOption);
      conversation.offer = { options, arriveBy: deadline };
      return { ...common, outcome: 'conflict', options };
    }
    const option = toOption(result.option);
    const { runnerUp } = result;
    conversation.offer = { options: [option], arriveBy: deadline };
    return {
      ...common,
      outcome: 'planned',
      options: [option],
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
  const { hour, minute } = toLocalTime(deadline, timeZone);
  const time = [hour, minute].map((part) => String(part).padStart(2, '0')).join(':');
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
    checks: plan.checks.map(
      ({ constraint, strength, status, stopId, overByS }): PlanCheck => ({
        constraint,
        strength,
        status,
        ...(stopId && { stopLabel: labelOf(stopId) }),
        ...(overByS && { overByS }),
      }),
    ),
  });
}
