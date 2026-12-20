import type { AiProvider, AiRequest, AiResponse } from '../../src/providers/ai/index.js';

type Call = [name: string, input: unknown];
/** A function answers from what it was sent, like the model copying a value it was given. */
type Step = Call[] | Partial<AiResponse> | Error | 'hang' | ((request: AiRequest) => Call[]);

/**
 * Stands in for the model in tests. It replays a fixed list of replies, so tests are free,
 * quick and always the same, and it keeps every request so tests can see what was sent.
 */
export class ScriptedAi implements AiProvider {
  readonly model = 'scripted';
  readonly requests: AiRequest[] = [];

  constructor(private readonly steps: Step[]) {}

  async respond(request: AiRequest): Promise<AiResponse> {
    this.requests.push(request);
    const step = this.steps[this.requests.length - 1];
    if (step === undefined) throw new Error('The script has no more replies');
    if (step === 'hang') return new Promise(() => {});
    if (step instanceof Error) throw step;
    const answer = typeof step === 'function' ? step(request) : step;

    const reply: AiResponse = {
      status: 'complete',
      toolCalls: [],
      raw: `reply ${this.requests.length}`,
      usage: { inputTokens: 100, outputTokens: 10 },
    };
    if (!Array.isArray(answer)) return { ...reply, ...answer };
    const toolCalls = answer.map(([name, input], i) => ({ id: `call-${i}`, name, input }));
    return { ...reply, toolCalls };
  }

  /** The tool results that the model was given before its reply number `index`. */
  resultsBefore(index: number) {
    const last = this.requests[index]?.messages.at(-1);
    return last?.role === 'tool_results' ? last.results : [];
  }
}

export const geocode = (query: string, role = 'destination'): Call => [
  'geocode_place',
  { query, role },
];
export const search = (query: string, near = 'on_the_way'): Call => [
  'search_nearby_places',
  { query, near },
];
export const ask = (question: string, optionRefs: string[] = []): Call => [
  'ask_user',
  { question, optionRefs },
];

export const stop = (id: string, refs: string[], extra: object = {}) => ({
  id,
  label: id,
  category: 'other',
  refs,
  optional: false,
  visitMinutes: null,
  accessibleParking: 'none',
  ...extra,
});

export const propose = (destinationRef: string, extra: object = {}): Call => [
  'propose_trip',
  {
    startRef: null,
    destination: { ref: destinationRef, label: 'mall', accessibleParking: 'none' },
    stops: [],
    order: [],
    arriveBy: null,
    maxDetour: null,
    cannotVerify: [],
    ...extra,
  },
];

/** What the app told the model about the trip and the places, before the driver's words. */
export function readContext(request: AiRequest) {
  const message = request.messages[0];
  if (message?.role !== 'user') throw new Error('Expected a user message');
  return JSON.parse(message.text.match(/<context>\n(.*)\n<\/context>/)![1]!);
}

/** Proposes the trip with the deadline the model was given, as the prompt asks it to. */
export const proposeKeepingDeadline =
  (destinationRef: string, extra: object = {}) =>
  (request: AiRequest): Call[] => [
    propose(destinationRef, { ...extra, arriveBy: readContext(request).currentTrip.arriveBy }),
  ];
