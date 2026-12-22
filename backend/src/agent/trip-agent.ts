import type { Coordinates, Place, PlanProgress } from '@wayfinder/shared';
import type { z } from 'zod';
import {
  AI_CALL_TIMEOUT_MS,
  AI_PRICES,
  AI_TURN_TIMEOUT_MS,
  CACHE_WRITE_FACTOR,
  MAX_AI_ROUNDS,
  MAX_LOOKUPS_PER_TURN,
  MAX_REMEMBERED_TURNS,
} from '../config/constants.js';
import type { EvaluationEvent } from '../models/evaluation-event.model.js';
import type {
  AiMessage,
  AiProvider,
  AiResponse,
  AiToolCall,
  AiToolResult,
} from '../providers/ai/index.js';
import type { PlaceService } from '../services/place.service.js';
import { AppError } from '../utils/app-error.js';
import { straightLineM } from '../utils/geo.js';
import type { Conversation } from './conversation.js';
import { PROMPT_VERSION, SYSTEM_PROMPT } from './prompt.js';
import {
  askUserInput,
  geocodePlaceInput,
  isToolName,
  lookupInput,
  searchNearbyInput,
  TOOLS,
  tripProposalInput,
  type ToolName,
  type TripProposal,
} from './tools.js';

export type AgentDecision =
  { type: 'propose'; proposal: TripProposal } | { type: 'ask'; question: string; options: Place[] };

export type AgentTurn = {
  conversation: Conversation;
  message: string;
  /** What the user's clock shows, such as "Friday 16:51". */
  localTime: string;
  record: (event: Omit<EvaluationEvent, 'traceId'>) => void;
  /** Called when a step starts, so the user can see what is happening. */
  onProgress?: (progress: PlanProgress) => void;
};

type TurnState = AgentTurn & {
  signal: AbortSignal;
  lookupsLeft: number;
  /** Where the trip ends, as far as this turn's lookups have shown. */
  destination?: Coordinates;
};

type ToolOutcome =
  | { status: 'decided'; decision: AgentDecision }
  | { status: 'ok' | 'rejected' | 'failed'; result: AiToolResult };

/** An error whose text is sent to the model, so it can correct itself. */
class ToolInputError extends Error {}

/**
 * Runs the exchange between the model and its tools. The model proposes; this code decides
 * what runs, checks every argument, and stops after a fixed time and number of rounds.
 */
export class TripAgent {
  constructor(
    private readonly ai: AiProvider,
    private readonly places: PlaceService,
    private readonly timeoutMs = AI_TURN_TIMEOUT_MS,
    private readonly callTimeoutMs = AI_CALL_TIMEOUT_MS,
  ) {}

  async run(turn: AgentTurn): Promise<AgentDecision> {
    const state: TurnState = {
      ...turn,
      signal: AbortSignal.timeout(this.timeoutMs),
      lookupsLeft: MAX_LOOKUPS_PER_TURN,
    };
    const messages: AiMessage[] = [{ role: 'user', text: describeTurn(turn) }];
    let failedRounds = 0;

    for (let round = 0; round < MAX_AI_ROUNDS; round++) {
      turn.onProgress?.({ step: round === 0 ? 'understanding' : 'choosing' });
      const { raw, toolCalls } = await this.askModel(messages, state);
      messages.push({ role: 'assistant', raw });
      if (toolCalls.length === 0) {
        messages.push({ role: 'user', text: 'Finish with propose_trip or ask_user.' });
        continue;
      }

      const results: AiToolResult[] = [];
      const outcomes = await this.runTools(toolCalls, state);
      for (const outcome of outcomes) {
        if (outcome.status === 'decided') return outcome.decision;
        results.push(outcome.result);
      }

      // One failed round is worth a retry. Two in a row means the provider is down.
      failedRounds = outcomes.every(({ status }) => status === 'failed') ? failedRounds + 1 : 0;
      if (failedRounds === 2) {
        throw new AppError('MAPS_UNAVAILABLE', 'Place search is unavailable right now.');
      }
      messages.push({ role: 'tool_results', results });
    }
    throw unavailable('The assistant could not work that out.');
  }

  private async askModel(messages: AiMessage[], state: TurnState): Promise<AiResponse> {
    const startedAt = Date.now();
    const record = (event: Pick<EvaluationEvent, 'outcome'> & Partial<EvaluationEvent>) =>
      state.record({
        step: 'ai_call',
        model: this.ai.model,
        promptVersion: PROMPT_VERSION,
        latencyMs: Date.now() - startedAt,
        ...event,
      });

    // Each call has its own limit, inside the limit for the whole turn.
    const signal = AbortSignal.any([state.signal, AbortSignal.timeout(this.callTimeoutMs)]);
    let response: AiResponse;
    try {
      const request = { system: SYSTEM_PROMPT, tools: TOOLS, messages: [...messages], signal };
      response = await stopAt(signal, this.ai.respond(request));
    } catch (cause) {
      const timedOut = signal.aborted;
      record({ outcome: 'failure', errorCode: timedOut ? 'timeout' : 'provider_error' });
      throw timedOut ? tookTooLong(cause) : unavailable(undefined, cause);
    }

    const { inputTokens, outputTokens } = response.usage;
    const isComplete = response.status === 'complete';
    record({
      outcome: isComplete ? 'success' : 'failure',
      errorCode: isComplete ? null : response.status,
      inputTokens,
      outputTokens,
      costUsd: calculateCost(this.ai.model, response.usage),
    });
    // A reply that was cut short can hold half a tool call that still looks valid.
    if (!isComplete) throw unavailable();
    return response;
  }

  private async runTools(calls: AiToolCall[], state: TurnState): Promise<ToolOutcome[]> {
    const queries = calls
      .filter(({ name }) => name === 'geocode_place' || name === 'search_nearby_places')
      .flatMap(({ input }) => lookupInput.safeParse(input).data?.query ?? [])
      .slice(0, state.lookupsLeft);
    if (queries.length) {
      state.onProgress?.({ step: 'looking_up', queries: [...new Set(queries)] });
    }

    // Named places first, because "on the way" needs to know where the trip ends.
    const isFirst = (call: AiToolCall) => call.name === 'geocode_place';
    const run = (call: AiToolCall) => this.runTool(call, state);
    const first = await Promise.all(calls.filter(isFirst).map(run));
    const rest = await Promise.all(calls.filter((call) => !isFirst(call)).map(run));
    return [...first, ...rest];
  }

  private async runTool(call: AiToolCall, state: TurnState): Promise<ToolOutcome> {
    const startedAt = Date.now();
    const record = (errorCode: string | null) =>
      state.record({
        // The model wrote this name, so an unknown one is not written down.
        step: isToolName(call.name) ? call.name : 'unknown_tool',
        outcome: errorCode ? 'failure' : 'success',
        errorCode,
        latencyMs: Date.now() - startedAt,
      });

    try {
      if (!isToolName(call.name)) throw new ToolInputError('There is no such tool.');
      const output = await stopAt(state.signal, this.tools[call.name](call.input, state));
      record(null);
      if (typeof output !== 'string') return { status: 'decided', decision: output };
      return { status: 'ok', result: { callId: call.id, content: output, isError: false } };
    } catch (error) {
      if (state.signal.aborted) {
        record('timeout');
        throw tookTooLong(error);
      }
      const isRejected = error instanceof ToolInputError;
      record(isRejected ? 'invalid_input' : 'tool_failed');
      const content = isRejected ? error.message : 'The lookup failed. Try it once more.';
      return {
        status: isRejected ? 'rejected' : 'failed',
        result: { callId: call.id, content, isError: true },
      };
    }
  }

  /** The allow-list in practice: a name that is not here cannot run. */
  private readonly tools: Record<
    ToolName,
    (input: unknown, state: TurnState) => Promise<string | AgentDecision>
  > = {
    geocode_place: async (input, state) => {
      const { query, role } = parse(geocodePlaceInput, input);
      const found = await this.lookUp(query, state.conversation.start, state);
      if (role === 'destination') state.destination ??= found[0]?.location;
      return describePlaces(found, state.conversation);
    },
    search_nearby_places: async (input, state) => {
      const { query, near } = parse(searchNearbyInput, input);
      const found = await this.lookUp(query, searchCenter(near, state), state);
      return describePlaces(found, state.conversation);
    },
    propose_trip: async (input, { conversation }) => readProposal(input, conversation),
    ask_user: async (input, { conversation }) => readQuestion(input, conversation),
  };

  private async lookUp(query: string, near: Coordinates, state: TurnState): Promise<Place[]> {
    if (state.lookupsLeft === 0) throw new ToolInputError('No lookups left. Finish now.');
    state.lookupsLeft--;
    return (await this.places.search({ query, near })).places;
  }
}

/** Returns nothing for a model whose price is unknown, instead of a wrong amount. */
export function calculateCost(model: string, usage: AiResponse['usage']): string | undefined {
  const price = AI_PRICES[model];
  if (!price) return undefined;
  const { inputTokens, cacheReadTokens = 0, cacheWriteTokens = 0, outputTokens } = usage;
  const fullPriceTokens = inputTokens - cacheReadTokens - cacheWriteTokens;
  const microDollars =
    (fullPriceTokens + cacheWriteTokens * CACHE_WRITE_FACTOR) * price.input +
    cacheReadTokens * price.cacheRead +
    outputTokens * price.output;
  return (microDollars / 1_000_000).toFixed(6);
}

function searchCenter(
  near: z.infer<typeof searchNearbyInput>['near'],
  { conversation, destination }: TurnState,
): Coordinates {
  const { start, trip } = conversation;
  const end = destination ?? (trip && conversation.find(trip.destination.ref)?.location) ?? start;
  if (near === 'start') return start;
  if (near === 'destination') return end;
  return { lat: (start.lat + end.lat) / 2, lng: (start.lng + end.lng) / 2 };
}

function readProposal(input: unknown, conversation: Conversation): AgentDecision {
  const proposal = parse(tripProposalInput, input);
  const { startRef, destination, stops, order } = proposal;

  const refs = [startRef, destination.ref, ...stops.flatMap((stop) => stop.refs)];
  findPlaces(
    refs.filter((ref) => ref !== null),
    conversation,
  );

  const ids = new Set(stops.map((stop) => stop.id));
  if (ids.size !== stops.length) throw new ToolInputError('Every stop needs its own id.');
  if (order.some(({ before, after }) => !ids.has(before) || !ids.has(after) || before === after)) {
    throw new ToolInputError('order may only name two different ids from stops.');
  }
  return { type: 'propose', proposal };
}

function readQuestion(input: unknown, conversation: Conversation): AgentDecision {
  const { question, optionRefs } = parse(askUserInput, input);
  return { type: 'ask', question, options: findPlaces(optionRefs, conversation) };
}

/** The guard against invented places: only refs that we handed out ourselves are accepted. */
function findPlaces(refs: string[], conversation: Conversation): Place[] {
  return refs.map((ref) => {
    const place = conversation.find(ref);
    if (!place) throw new ToolInputError(`Unknown ref ${ref}. Look the place up first.`);
    return place;
  });
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  throw new ToolInputError(`Invalid input. ${problems.join('; ')}`);
}

const describePlaces = (places: Place[], conversation: Conversation) =>
  JSON.stringify(
    places.map((place) => toModelPlace(conversation.remember(place), place, conversation.start)),
  );

/** The distance helps tell places apart. Coordinates are never sent to the model. */
const toModelPlace = (ref: string, { name, address, location }: Place, start: Coordinates) => ({
  ref,
  name,
  address,
  kmFromStart: Math.round(straightLineM(start, location) / 1000),
});

function describeTurn({ conversation, message, localTime }: AgentTurn) {
  const context = {
    localTime,
    earlierMessages: conversation.turns.slice(-MAX_REMEMBERED_TURNS),
    knownPlaces: conversation
      .knownPlaces()
      .map(([ref, place]) => toModelPlace(ref, place, conversation.start)),
    currentTrip: conversation.trip,
    ...(conversation.drive && { alreadyVisited: conversation.drive.visitedLabels }),
  };
  return `<context>\n${JSON.stringify(context)}\n</context>\n\n<driver>\n${message}\n</driver>`;
}

const unavailable = (reason = 'The assistant is unavailable right now.', cause?: unknown) =>
  new AppError('AI_UNAVAILABLE', `${reason} You can choose the places yourself.`, { cause });

const tookTooLong = (cause: unknown) => unavailable('The assistant took too long.', cause);

/** Stops waiting when time is up, even for work that cannot be cancelled. */
function stopAt<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}
