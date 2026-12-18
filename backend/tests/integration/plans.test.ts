import { planResponseSchema, type PlanResponse } from '@wayfinder/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { db, pool } from '../../src/db/client.js';
import { evaluationEvents, users } from '../../src/db/schema.js';
import { SimulatedMapsProvider } from '../../src/providers/maps/simulated-maps-provider.js';
import { toDeadline } from '../../src/services/plan.service.js';
import { ask, geocode, propose, ScriptedAi, search, stop } from '../helpers/scripted-ai.js';

beforeEach(async () => {
  await db.delete(users);
  await db.delete(evaluationEvents);
});
afterAll(() => pool.end());

const start = { lat: 47.56, lng: -52.71 };

async function setUp(steps: ConstructorParameters<typeof ScriptedAi>[0] | null) {
  const ai = steps && new ScriptedAi(steps);
  const app = createApp({ maps: new SimulatedMapsProvider(), ai });
  const signIn = async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/sessions').expect(201);
    const send = (message: string, extra: object = {}) =>
      agent
        .post('/api/v1/plans')
        .send({ message, start, timeZone: 'America/St_Johns', ...extra });
    /** Also checks that the response has the shape promised to the frontend. */
    const plan = async (message: string, conversationId?: string): Promise<PlanResponse> =>
      planResponseSchema.parse((await send(message, { conversationId }).expect(200)).body);
    return { send, plan };
  };
  return { ai, signIn, ...(await signIn()) };
}

const inMinutes = (minutesFromNow: number) => ({
  arriveBy: { time: null, minutesFromNow, strength: 'must' },
});

describe('planning by text', () => {
  it('returns a checked plan with real places, times and a route', async () => {
    const { plan } = await setUp([
      [geocode('the mall'), search('gas')],
      [
        propose('p1', {
          stops: [stop('gas', ['p3'], { category: 'fuel' })],
          cannotVerify: ['quiet'],
          ...inMinutes(60),
        }),
      ],
    ]);
    const body = await plan('Mall, stop for gas, in an hour');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);

    const [gas, mall] = body.itinerary.stops;
    expect(gas).toMatchObject({ label: 'gas', visitAssumed: true });
    expect(gas!.place.name).toBe('Sample Fuel Stop');
    expect(Date.parse(gas!.leaveAt) - Date.parse(gas!.arriveAt)).toBe(10 * 60_000);
    expect(mall!.place.name).toBe('Sample Mall North');
    expect(body).toMatchObject({ source: 'simulated', cannotVerify: ['quiet'] });
    expect(body.route.legs).toHaveLength(2);
    expect(body.itinerary.checks).toContainEqual({
      constraint: 'opening_hours',
      strength: 'must',
      status: 'not_confirmed',
      stopLabel: 'gas',
    });
  });

  it('explains a conflict with alternatives', async () => {
    const { plan } = await setUp([
      [geocode('the mall'), search('gas')],
      [propose('p1', { stops: [stop('gas', ['p3'])], ...inMinutes(10) })],
    ]);
    const body = await plan('Gas, then the mall in 10 minutes');
    if (body.outcome !== 'conflict') throw new Error(`Got ${body.outcome}`);
    const broken = body.alternatives.map((option) =>
      option.checks.filter((check) => check.status === 'not_met').map((c) => c.constraint),
    );
    expect(broken).toEqual([['arrive_by'], ['visit']]);
  });

  it('remembers the question when the user answers it', async () => {
    const { ai, plan } = await setUp([
      [geocode('the mall')],
      [ask('Which mall?', ['p1', 'p2'])],
      [propose('p2')],
    ]);
    const question = await plan('Take me to the mall');
    if (question.outcome !== 'question') throw new Error(`Got ${question.outcome}`);
    expect(question.options).toHaveLength(2);

    const answer = await plan('the south one', question.conversationId);
    if (answer.outcome !== 'planned') throw new Error(`Got ${answer.outcome}`);
    expect(answer.itinerary.stops[0]!.place.name).toBe('Sample Mall South');
    expect(JSON.stringify(ai!.requests[2]!.messages[0])).toContain('Which mall?');
  });

  it('keeps the original deadline when the trip is changed later', async () => {
    const { ai, plan } = await setUp([
      [geocode('the mall')],
      [propose('p1', inMinutes(60))],
      [propose('p1')],
    ]);
    const { conversationId } = await plan('The mall, within an hour');
    await plan('Add a pharmacy', conversationId);

    // Sent as a clock time, because "in 60 minutes" would start counting again.
    const context = JSON.stringify(ai!.requests[2]!.messages[0]).replaceAll('\\', '');
    expect(context).toMatch(/"arriveBy":{"time":"\d\d:\d\d","minutesFromNow":null/);
  });

  it('asks again when the deadline has already passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T21:00:00Z') });
    try {
      const { plan } = await setUp([
        [geocode('the mall')],
        [propose('p1', { arriveBy: { time: '16:30', minutesFromNow: null, strength: 'must' } })],
      ]);
      expect(await plan('The mall before 4:30')).toMatchObject({
        outcome: 'question',
        question: expect.stringContaining('16:30 has already passed'),
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('limits and failures', () => {
  it("does not open another user's conversation", async () => {
    const { plan, signIn } = await setUp([[ask('Where to?')]]);
    const { conversationId } = await plan('Hello');
    const other = await signIn();
    const { body } = await other.send('Hi', { conversationId }).expect(404);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('says so when planning by text is switched off', async () => {
    const { send } = await setUp(null);
    const { body } = await send('Take me to the mall').expect(503);
    expect(body.error.code).toBe('AI_UNAVAILABLE');
  });

  it('hides the reason for an AI failure from the user', async () => {
    const { send } = await setUp([new Error('invalid x-api-key')]);
    const { body } = await send('Take me to the mall').expect(503);
    expect(body.error.code).toBe('AI_UNAVAILABLE');
    expect(JSON.stringify(body)).not.toContain('x-api-key');
  });

  it.each([{ message: ' ' }, { message: 'x'.repeat(501) }, { timeZone: 'Mars/Base' }])(
    'rejects invalid input %#',
    async (extra) => {
      const { send, ai } = await setUp([]);
      await send('Take me to the mall', extra).expect(400);
      expect(ai!.requests).toHaveLength(0);
    },
  );

  it('measures every step without storing what the user wrote', async () => {
    const { plan } = await setUp([[geocode('the mall')], [propose('p1')]]);
    await plan('Take me to my secret meeting at the mall');
    const rows = await vi.waitFor(async () => {
      const found = await db.select().from(evaluationEvents);
      expect(found).toHaveLength(4);
      return found;
    });
    expect(new Set(rows.map((row) => row.traceId)).size).toBe(1);
    expect(rows.find((row) => row.step === 'ai_call')).toMatchObject({
      model: 'scripted',
      promptVersion: expect.stringMatching(/^plan-trip-v/),
      inputTokens: 100,
    });
    expect(JSON.stringify(rows)).not.toMatch(/secret|mall/i);
  });
});

describe('toDeadline', () => {
  const at = (time: string, now: string) =>
    toDeadline(
      { time, minutesFromNow: null, strength: 'must' },
      new Date(now),
      'America/St_Johns',
    ).toISOString();

  it("reads a time on the user's own clock", () => {
    expect(at('16:30', '2026-12-18T18:00:00Z')).toBe('2026-12-18T20:00:00.000Z');
  });

  it('reads a time just after midnight as tomorrow', () => {
    expect(at('00:30', '2026-12-19T03:00:00Z')).toBe('2026-12-19T04:00:00.000Z');
  });
});
