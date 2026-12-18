import type { AiProvider, AiRequest, AiResponse } from '../../src/providers/ai/index.js';

type Call = [name: string, input: unknown];
type Step = Call[] | Partial<AiResponse> | Error | 'hang';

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

    const reply: AiResponse = {
      status: 'complete',
      toolCalls: [],
      raw: `reply ${this.requests.length}`,
      usage: { inputTokens: 100, outputTokens: 10 },
    };
    if (!Array.isArray(step)) return { ...reply, ...step };
    const toolCalls = step.map(([name, input], i) => ({ id: `call-${i}`, name, input }));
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
