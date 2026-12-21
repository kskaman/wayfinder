import {
  PLAN_EVENTS_TYPE,
  planEventSchema,
  planResponseSchema,
  tripDetailSchema,
  type Place,
  type PlanResponse,
} from '@wayfinder/shared';
import { eq, isNotNull, or } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { DAY_MS } from '../../src/config/constants.js';
import { db, pool } from '../../src/db/client.js';
import { evaluationEvents, trips, tripStops, users } from '../../src/db/schema.js';
import { tripModel } from '../../src/models/trip.model.js';
import type { MapsProvider } from '../../src/providers/maps/index.js';
import { SimulatedMapsProvider } from '../../src/providers/maps/simulated-maps-provider.js';
import { toDeadline } from '../../src/services/plan.service.js';
import {
  ask,
  geocode,
  propose,
  proposeKeepingDeadline,
  readContext,
  ScriptedAi,
  search,
  stop,
} from '../helpers/scripted-ai.js';

beforeEach(async () => {
  await db.delete(users);
  await db.delete(evaluationEvents);
});
afterAll(() => pool.end());

const start = { lat: 47.56, lng: -52.71 };

async function setUp(
  steps: ConstructorParameters<typeof ScriptedAi>[0] | null,
  maps: MapsProvider = new SimulatedMapsProvider(),
) {
  const ai = steps && new ScriptedAi(steps);
  const app = createApp({ maps, ai });
  const signIn = async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/sessions').expect(201);
    const send = (message: string, extra: object = {}) =>
      agent.post('/api/v1/plans').send({ message, start, timeZone: 'America/St_Johns', ...extra });
    /** Also checks that the response has the shape promised to the frontend. */
    const plan = async (message: string, conversationId?: string): Promise<PlanResponse> =>
      planResponseSchema.parse((await send(message, { conversationId }).expect(200)).body);
    return { agent, send, plan };
  };
  return { ai, signIn, ...(await signIn()) };
}

const storedPlaces = () =>
  db
    .select()
    .from(tripStops)
    .where(or(isNotNull(tripStops.placeId), isNotNull(tripStops.lat)));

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

    const [gas, mall] = body.options[0].itinerary.stops;
    expect(gas).toMatchObject({ label: 'gas', visitAssumed: true });
    expect(gas!.place.name).toBe('Sample Fuel Stop');
    expect(Date.parse(gas!.leaveAt) - Date.parse(gas!.arriveAt)).toBe(10 * 60_000);
    expect(mall!.place.name).toBe('Sample Mall North');
    expect(body).toMatchObject({ source: 'simulated', cannotVerify: ['quiet'] });
    expect(body.options[0].route.legs).toHaveLength(2);
    expect(body.options[0].itinerary.checks).toContainEqual({
      constraint: 'opening_hours',
      strength: 'must',
      status: 'not_confirmed',
      stopLabel: 'gas',
    });
  });

  it('lets the user save a trip by another road, with the same stops', async () => {
    const { agent, plan } = await setUp([[geocode('the mall')], [propose('p1')]]);
    const body = await plan('Take me to the mall');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
    const [best, other] = body.options;
    expect(other!.route.path).not.toEqual(best.route.path);
    expect(Date.parse(other!.itinerary.stops[0]!.arriveAt)).toBeGreaterThan(
      Date.parse(best.itinerary.stops[0]!.arriveAt),
    );
    const saved = await agent
      .post('/api/v1/trips')
      .send({ conversationId: body.conversationId, planId: other!.planId })
      .expect(201);
    expect(saved.body.stops.at(-1).placeId).toBe(best.itinerary.stops[0]!.place.placeId);
  });

  it('starts where the user said, and says where that is', async () => {
    const { plan } = await setUp([
      [geocode('the mall')],
      [propose('p1', { startRef: 'p2' })],
      [propose('p1')],
    ]);
    const body = await plan('From the south mall to the north mall');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
    expect(body.startPlace?.name).toBe('Sample Mall South');
    expect(body.options[0].route.path[0]).toEqual(body.startPlace!.location);

    const fromHere = await plan('Actually, from here', body.conversationId);
    expect(fromHere).toMatchObject({ outcome: 'planned', startPlace: null });
  });

  it('explains a conflict with alternatives', async () => {
    const { plan } = await setUp([
      [geocode('the mall'), search('gas')],
      [propose('p1', { stops: [stop('gas', ['p3'])], ...inMinutes(10) })],
    ]);
    const body = await plan('Gas, then the mall in 10 minutes');
    if (body.outcome !== 'conflict') throw new Error(`Got ${body.outcome}`);
    const broken = body.options.map(({ itinerary }) =>
      itinerary.checks.filter((check) => check.status === 'not_met').map((c) => c.constraint),
    );
    expect(broken).toEqual([['arrive_by'], ['visit']]);
  });

  it('never mistakes a stop for the destination, whatever id the model gives it', async () => {
    const { plan } = await setUp([
      [geocode('the mall'), search('gas')],
      [propose('p1', { stops: [stop('destination', ['p3'], { label: 'gas' })] })],
    ]);
    const body = await plan('Gas, then the mall');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
    const stops = body.options[0].itinerary.stops.map(({ label, place }) => [label, place.name]);
    expect(stops).toEqual([
      ['gas', 'Sample Fuel Stop'],
      ['mall', 'Sample Mall North'],
    ]);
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
    expect(answer.options[0].itinerary.stops[0]!.place.name).toBe('Sample Mall South');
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

describe('reporting each step', () => {
  async function steps(script: ConstructorParameters<typeof ScriptedAi>[0]) {
    const { send } = await setUp(script);
    const response = await send('Take me to the mall, and stop for gas')
      .set('Accept', PLAN_EVENTS_TYPE)
      .buffer(true)
      .parse((res, done) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (part: string) => (text += part));
        res.on('end', () => done(null, text));
      });
    const lines = String(response.body).trim().split('\n');
    return lines.map((line) => planEventSchema.parse(JSON.parse(line)));
  }

  it('says what it is doing while it plans, and then sends the plan', async () => {
    const events = await steps([
      [geocode('the mall'), search('gas'), ['send_email', { query: 'secret' }]],
      [propose('p1', { stops: [stop('gas', ['p3'])] })],
    ]);
    expect(events.slice(0, -1).map((event) => event.type === 'progress' && event.progress)).toEqual(
      [
        { step: 'understanding' },
        { step: 'looking_up', queries: ['the mall', 'gas'] },
        { step: 'choosing' },
        { step: 'comparing_routes' },
      ],
    );
    expect(events.at(-1)).toMatchObject({ type: 'done', response: { outcome: 'planned' } });
  });

  it('reports a failure in the last line, without the reason', async () => {
    const events = await steps([[geocode('the mall')], new Error('invalid x-api-key')]);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: 'AI_UNAVAILABLE' },
      requestId: expect.any(String),
    });
    expect(JSON.stringify(events)).not.toContain('x-api-key');
  });

  it('still answers with a status code when it fails before the first step', async () => {
    const { send } = await setUp(null);
    const { body } = await send('Take me to the mall').set('Accept', PLAN_EVENTS_TYPE).expect(503);
    expect(body.error.code).toBe('AI_UNAVAILABLE');
  });
});

describe('choosing one of the offered places', () => {
  it("passes on a reference, never the place's own text", async () => {
    const { ai, agent, plan } = await setUp([
      [geocode('the mall')],
      [ask('Which mall?', ['p1', 'p2'])],
      [propose('p2')],
    ]);
    const question = await plan('Take me to the mall');
    if (question.outcome !== 'question') throw new Error(`Got ${question.outcome}`);
    const choose = (chosenPlaceId: string) =>
      agent.post('/api/v1/plans').send({
        start,
        timeZone: 'UTC',
        conversationId: question.conversationId,
        chosenPlaceId,
      });

    await choose('not-offered').expect(404);
    await choose(question.options[1]!.placeId).expect(200);
    const sent = JSON.stringify(ai!.requests[2]!.messages[0]);
    expect(sent.split('<driver>')[1]).toContain('I choose p2.');
  });
});

describe('planning by hand', () => {
  async function searchByHand() {
    const context = await setUp(null);
    const find = async (query: string): Promise<Place> =>
      (await context.agent.post('/api/v1/places/search').send({ query })).body.places[0];
    const planTo = (destination: object, stops: object[] = [], agent = context.agent) =>
      agent.post('/api/v1/plans/manual').send({ start, destination, stops });
    return { ...context, find, planTo };
  }

  it('uses the same planner without the AI', async () => {
    const { find, planTo } = await searchByHand();
    const mall = { label: 'mall', placeId: (await find('mall')).placeId };
    const fuel = { label: 'fuel', placeId: (await find('fuel')).placeId };
    const plan = planResponseSchema.parse((await planTo(mall, [fuel]).expect(200)).body);
    if (plan.outcome !== 'planned') throw new Error(`Got ${plan.outcome}`);
    expect(plan.options[0].itinerary.stops.map((s) => s.label)).toEqual(['fuel', 'mall']);
  });

  it('only accepts places that this user found, and never their details', async () => {
    const { signIn, find, planTo } = await searchByHand();
    const place = await find('mall');
    await planTo({ label: 'mall', place: { ...place, name: 'Made up' } }).expect(400);
    await planTo({ label: 'mall', placeId: 'made-up' }).expect(404);
    const other = await signIn();
    await planTo({ label: 'mall', placeId: place.placeId }, [], other.agent).expect(404);
  });
});

describe('saving a trip', () => {
  async function planTrip(maps?: MapsProvider) {
    const context = await setUp(
      [
        [geocode('the mall'), search('gas')],
        [propose('p1', { stops: [stop('gas', ['p3'])], ...inMinutes(60) })],
        [propose('p2')],
      ],
      maps,
    );
    const body = await context.plan('Mall with a gas stop');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
    const save = (extra: object = {}) =>
      context.agent
        .post('/api/v1/trips')
        .send({ conversationId: body.conversationId, planId: body.options[0].planId, ...extra });
    return { ...context, body, save };
  }

  it('saves nothing until the user confirms', async () => {
    const { save } = await planTrip();
    expect(await db.select().from(trips)).toHaveLength(0);
    const { body: trip } = await save().expect(201);
    expect(trip).toMatchObject({ status: 'confirmed', arriveBy: expect.any(String) });
    expect(trip.stops.map((s: { label: string }) => s.label)).toEqual([
      'Simulated address',
      'gas',
      'mall',
    ]);
  });

  it('saves one trip however often, or at once, it is confirmed', async () => {
    const { save } = await planTrip();
    const responses = await Promise.all([save(), save(), save()]);
    responses.push(await save());
    expect(new Set(responses.map(({ status, body }) => `${status} ${body.id}`)).size).toBe(1);
    expect(await db.select().from(trips)).toHaveLength(1);
    expect(await db.select().from(tripStops)).toHaveLength(3);
  });

  it('keeps the address of the start, but not its coordinates or the names found', async () => {
    const { save } = await planTrip();
    await save();
    const stops = await db.select().from(tripStops);
    expect(stops.find((s) => s.kind === 'origin')).toMatchObject({
      label: 'Simulated address',
      lat: null,
      lng: null,
    });
    expect(stops.find((s) => s.kind === 'destination')!.coordinatesExpireAt).toBeInstanceOf(Date);
    expect(JSON.stringify(stops)).not.toContain('Sample');
  });

  it('names the start after a place the user chose or named', async () => {
    const { save } = await planTrip();
    const { body: chosen } = await save({ startLabel: ' Avalon Mall ' }).expect(201);
    expect(chosen.stops[0]).toMatchObject({ kind: 'origin', label: 'Avalon Mall' });

    const { agent, plan } = await setUp([
      [geocode('the mall')],
      [propose('p1', { startRef: 'p2' })],
    ]);
    const body = await plan('From the south mall to the north mall');
    if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
    const { body: named } = await agent
      .post('/api/v1/trips')
      .send({ conversationId: body.conversationId, planId: body.options[0].planId })
      .expect(201);
    expect(named.stops[0].label).toBe('Sample Mall South');
  });

  it('saves the trip without the address when it cannot be found', async () => {
    const maps = new SimulatedMapsProvider();
    maps.findAddress = async () => {
      throw new Error('Address lookup is down');
    };
    const { save } = await planTrip(maps);
    const { body: trip } = await save().expect(201);
    expect(trip.stops[0].label).toBe('Your location');
  });

  it('refuses an outdated plan, an unknown one and extra fields', async () => {
    const { body, plan, save } = await planTrip();
    await save({ planId: crypto.randomUUID() }).expect(404);
    await save({ stops: [] }).expect(400);
    await plan('The south mall instead', body.conversationId);
    await save().expect(404);
  });

  it('waits until the user accepts that parking they need is not confirmed', async () => {
    /** Nobody knows whether the pharmacy has accessible parking. */
    const planPharmacy = async (accessibleParking: string) => {
      const { agent, plan } = await setUp([
        [geocode('the mall'), search('pharmacy')],
        [propose('p1', { stops: [stop('pharmacy', ['p3'], { accessibleParking })] })],
      ]);
      const body = await plan('A pharmacy with accessible parking, then the mall');
      if (body.outcome !== 'planned') throw new Error(`Got ${body.outcome}`);
      const { conversationId, options } = body;
      return (extra: object = {}) =>
        agent.post('/api/v1/trips').send({ conversationId, planId: options[0].planId, ...extra });
    };
    const save = await planPharmacy('must');
    expect((await save().expect(409)).body.error.message).toContain('not confirmed');
    await save({ acceptsUnconfirmed: false }).expect(409);
    expect(await db.select().from(trips)).toHaveLength(0);
    await save({ acceptsUnconfirmed: true }).expect(201);

    const saveWish = await planPharmacy('prefer');
    await saveWish().expect(201);
  });

  it("does not save or show another user's plan", async () => {
    const { signIn, body, save } = await planTrip();
    await save().expect(201);
    const other = await signIn();
    await other.agent
      .post('/api/v1/trips')
      .send({ conversationId: body.conversationId, planId: body.options[0].planId })
      .expect(404);
  });
});

describe('driving a saved trip', () => {
  async function saveTrip() {
    const context = await setUp([
      [geocode('the mall'), search('gas')],
      [propose('p1', { stops: [stop('gas', ['p3'], { category: 'fuel' })] })],
    ]);
    const plan = await context.plan('Mall with a gas stop');
    if (plan.outcome !== 'planned') throw new Error(`Got ${plan.outcome}`);
    const { body } = await context.agent
      .post('/api/v1/trips')
      .send({ conversationId: plan.conversationId, planId: plan.options[0].planId });
    const url = `/api/v1/trips/${body.id}`;
    const update = (status: string) => context.agent.patch(url).send({ status });
    return { ...context, url, update };
  }

  it('returns where the stops are, but not where the user started', async () => {
    const { agent, url } = await saveTrip();
    const trip = tripDetailSchema.parse((await agent.get(url).expect(200)).body);
    expect(trip.stops.map((s) => [s.label, s.location !== null, s.visitS])).toEqual([
      ['Simulated address', false, 0],
      ['gas', true, 600],
      ['mall', true, 0],
    ]);
  });

  it('forgets the places once they expire', async () => {
    const { agent, url } = await saveTrip();
    const [stop] = await db.select().from(tripStops).where(isNotNull(tripStops.lat));
    expect(stop!.coordinatesExpireAt!.getTime()).toBeLessThanOrEqual(Date.now() + DAY_MS);
    await db
      .update(tripStops)
      .set({ coordinatesExpireAt: new Date(0) })
      .where(isNotNull(tripStops.lat));
    const { body } = await agent.get(url).expect(200);
    expect(body.stops.every((s: { location: unknown }) => s.location === null)).toBe(true);

    await tripModel.forgetPlaces('expired');
    expect(await storedPlaces()).toHaveLength(0);
  });

  it.each(['completed', 'cancelled'])('forgets the places of a trip that is %s', async (status) => {
    const { agent, url, update } = await saveTrip();
    await update('active').expect(200);
    expect(await storedPlaces()).toHaveLength(2);
    await update(status).expect(200);
    expect(await storedPlaces()).toHaveLength(0);
    // The history keeps the user's own words.
    const { body } = await agent.get(url).expect(200);
    expect(body.stops.map((s: { label: string }) => s.label)).toEqual([
      'Simulated address',
      'gas',
      'mall',
    ]);
  });

  it('keeps the places of every other trip when one ends', async () => {
    const ending = await saveTrip();
    await saveTrip();
    expect(await storedPlaces()).toHaveLength(4);
    await ending.update('cancelled').expect(200);
    expect(await storedPlaces()).toHaveLength(2);
  });

  it('can be started and finished, also when a request is repeated', async () => {
    const { update } = await saveTrip();
    await update('completed').expect(409);
    await update('active').expect(200);
    await update('active').expect(200);
    expect((await update('completed').expect(200)).body.status).toBe('completed');
    await update('active').expect(409);
    await update('draft').expect(400);
  });

  it('ends the trip in progress when the same user starts another one', async () => {
    const { agent } = await setUp(null);
    const someoneElse = await saveTrip();
    await someoneElse.update('active').expect(200);
    const userId = (await agent.post('/api/v1/sessions').expect(200)).body.userId;
    const rows = await db
      .insert(trips)
      .values([1, 2].map(() => ({ userId, status: 'confirmed' as const })))
      .returning();
    const [first, second] = rows.map((trip) => `/api/v1/trips/${trip.id}`);
    const status = async (url: string) => (await agent.get(url).expect(200)).body.status;

    await agent.patch(first!).send({ status: 'active' }).expect(200);
    await agent.patch(second!).send({ status: 'active' }).expect(200);
    expect([await status(first!), await status(second!)]).toEqual(['cancelled', 'active']);
    expect((await someoneElse.agent.get(someoneElse.url)).body.status).toBe('active');

    // A trip that cannot start leaves the one in progress alone.
    await agent.patch(first!).send({ status: 'active' }).expect(409);
    expect(await status(second!)).toBe('active');
  });

  it('keeps one trip in progress when several are started at the same moment', async () => {
    const { agent } = await setUp(null);
    const userId = (await agent.post('/api/v1/sessions').expect(200)).body.userId;
    const rows = await db
      .insert(trips)
      .values([1, 2, 3, 4].map(() => ({ userId, status: 'confirmed' as const })))
      .returning();
    await Promise.all(
      rows.map(({ id }) =>
        agent.patch(`/api/v1/trips/${id}`).send({ status: 'active' }).expect(200),
      ),
    );
    const { body } = await agent.get('/api/v1/trips').expect(200);
    const active = body.trips.filter((trip: { status: string }) => trip.status === 'active');
    expect(active).toHaveLength(1);
  });

  it('forgets the places of a trip that another one replaced', async () => {
    const { agent, update } = await saveTrip();
    await update('active').expect(200);
    const userId = (await agent.post('/api/v1/sessions').expect(200)).body.userId;
    const [next] = await db.insert(trips).values({ userId, status: 'confirmed' }).returning();
    expect(await storedPlaces()).toHaveLength(2);
    await agent.patch(`/api/v1/trips/${next!.id}`).send({ status: 'active' }).expect(200);
    expect(await storedPlaces()).toHaveLength(0);
  });

  it('ends a trip that was left in progress for more than a day', async () => {
    const recent = await saveTrip();
    await recent.update('active').expect(200);
    const abandoned = await saveTrip();
    await abandoned.update('active').expect(200);
    await db
      .update(trips)
      .set({ updatedAt: new Date(Date.now() - DAY_MS - 1000) })
      .where(eq(trips.id, abandoned.url.split('/').at(-1)!));

    await tripModel.endAbandoned();

    expect((await abandoned.agent.get(abandoned.url)).body.status).toBe('cancelled');
    expect((await recent.agent.get(recent.url)).body.status).toBe('active');
  });

  it('is closed to other users', async () => {
    const { signIn, url } = await saveTrip();
    const other = await signIn();
    await other.agent.get(url).expect(404);
    await other.agent.patch(url).send({ status: 'active' }).expect(404);
  });
});

describe('changing a trip while driving it', () => {
  /** Coffee, gas and the mall, saved and started, with every kind of limit. */
  async function drive(...replies: ConstructorParameters<typeof ScriptedAi>[0]) {
    const context = await setUp([
      [geocode('the mall'), search('gas'), search('coffee')],
      [
        propose('p1', {
          destination: { ref: 'p1', label: 'mall', accessibleParking: 'must' },
          stops: [stop('coffee', ['p4']), stop('gas', ['p3'], { optional: true })],
          order: [{ before: 'coffee', after: 'gas', strength: 'must' }],
          maxDetour: { minutes: 30, strength: 'prefer' },
          ...inMinutes(120),
        }),
      ],
      ...replies,
    ]);
    const { agent, plan } = context;
    const first = await plan('Coffee, gas, then the mall');
    if (first.outcome !== 'planned') throw new Error(`Got ${first.outcome}`);
    const coffeeId = first.options[0].itinerary.stops[0]!.place.placeId;
    const { body: trip } = await agent
      .post('/api/v1/trips')
      .send({ conversationId: first.conversationId, planId: first.options[0].planId });
    await agent.patch(`/api/v1/trips/${trip.id}`).send({ status: 'active' }).expect(200);

    const driveContext = { tripId: trip.id as string, visitedPlaceIds: [coffeeId] };
    const change = async (message: string, extra: object = { drive: driveContext }) => {
      const changed = planResponseSchema.parse(
        (await context.send(message, extra).expect(200)).body,
      );
      if (changed.outcome !== 'planned') throw new Error(`Got ${changed.outcome}`);
      const accepted = {
        conversationId: changed.conversationId,
        planId: changed.options[0].planId,
        // What was known about parking at the mall is not stored with the trip.
        acceptsUnconfirmed: true,
      };
      return { changed, accepted };
    };
    const accept = (body: object, tripId = trip.id) =>
      agent.put(`/api/v1/trips/${tripId}/plan`).send(body);
    const labels = async () =>
      (await agent.get(`/api/v1/trips/${trip.id}`)).body.stops.map(
        (s: { label: string }) => s.label,
      );
    const saveProgress = (stopsDone: unknown) =>
      agent.put(`/api/v1/trips/${trip.id}/progress`).send({ stopsDone });
    const doneLabels = async () =>
      (await agent.get(`/api/v1/trips/${trip.id}`)).body.stops
        .filter((s: { done: boolean }) => s.done)
        .map((s: { label: string }) => s.label);
    return {
      ...context,
      trip,
      first,
      driveContext,
      change,
      accept,
      labels,
      saveProgress,
      doneLabels,
    };
  }

  /** What the model was told before its third reply, which is the first one on the road. */
  const contextOf = (ai: ScriptedAi | null) => readContext(ai!.requests[2]!);

  const addPharmacy = [
    [search('pharmacy')],
    proposeKeepingDeadline('p2', {
      destination: { ref: 'p3', label: 'mall', accessibleParking: 'must' },
      stops: [stop('stop_2', ['p2'], { label: 'gas' }), stop('pharmacy', ['p4'])],
      order: [{ before: 'stop_2', after: 'pharmacy', strength: 'must' }],
    }),
  ] as ConstructorParameters<typeof ScriptedAi>[0];

  it('tells the model what is left, with every need the user had', async () => {
    const { ai, change, trip } = await drive(...addPharmacy);
    await change('Add a pharmacy after the gas station');

    const { currentTrip, alreadyVisited, knownPlaces } = contextOf(ai);
    expect(alreadyVisited).toEqual(['coffee']);
    expect(currentTrip).toMatchObject({
      destination: { label: 'mall', accessibleParking: 'must' },
      stops: [{ label: 'gas', optional: true, visitMinutes: 15 }],
      order: [],
      arriveBy: { time: expect.stringMatching(/^\d\d:\d\d$/), strength: 'must' },
      maxDetour: { minutes: 30, strength: 'prefer' },
    });
    expect(JSON.stringify(knownPlaces)).not.toMatch(/"lat"|47\.\d\d/);
    expect(trip.arriveBy).not.toBeNull();
  });

  it('changes only what is ahead, and only after the user accepts it', async () => {
    const { change, accept, labels } = await drive(...addPharmacy);
    const { accepted } = await change('Add a pharmacy after the gas station');
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);

    const [{ body }] = await Promise.all([
      accept(accepted).expect(200),
      accept(accepted).expect(200),
    ]);
    expect(body.status).toBe('active');
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'pharmacy', 'mall']);

    await accept(accepted).expect(200);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'pharmacy', 'mall']);
    const positions = await db.select({ position: tripStops.position }).from(tripStops);
    expect(positions).toHaveLength(5);
  });

  it('also waits on the road until the user accepts that parking is not confirmed', async () => {
    const { change, accept, labels } = await drive(
      [search('pharmacy')],
      proposeKeepingDeadline('p3', {
        stops: [stop('pharmacy', ['p4'], { accessibleParking: 'must' })],
      }),
    );
    const { accepted } = await change('A pharmacy instead. I need accessible parking there');
    await accept({ ...accepted, acceptsUnconfirmed: undefined }).expect(409);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
    await accept(accepted).expect(200);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'pharmacy', 'mall']);
  });

  it('waits until the driver accepts a later deadline, or none', async () => {
    // The model may count "within 90 minutes" again from now, or leave the deadline out.
    for (const deadline of [inMinutes(150), { arriveBy: null }]) {
      const { agent, trip, change, accept, labels } = await drive(
        [search('pharmacy')],
        [propose('p3', { stops: [stop('pharmacy', ['p4'])], ...deadline })],
      );
      const { changed, accepted } = await change('Add a pharmacy');
      expect((await accept(accepted).expect(409)).body.error.message).toContain('deadline');
      await accept({ ...accepted, acceptsNewDeadline: false }).expect(409);
      expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);

      await accept({ ...accepted, acceptsNewDeadline: true }).expect(200);
      const { body } = await agent.get(`/api/v1/trips/${trip.id}`).expect(200);
      expect(body).toMatchObject({ arriveBy: changed.arriveBy, stops: [{}, {}, {}, {}] });
    }
  });

  it('needs no acceptance to keep the deadline, or to bring it forward', async () => {
    const earlier = await drive(
      [search('pharmacy')],
      [propose('p3', { stops: [stop('pharmacy', ['p4'])], ...inMinutes(60) })],
    );
    await earlier.accept((await earlier.change('Add a pharmacy')).accepted).expect(200);

    const same = await drive(...addPharmacy);
    const { changed, accepted } = await same.change('Add a pharmacy');
    await same.accept(accepted).expect(200);
    // The clock time without its seconds, so never later than the saved deadline.
    expect(Date.parse(changed.arriveBy!)).toBeLessThanOrEqual(Date.parse(same.trip.arriveBy));
    expect(Date.parse(same.trip.arriveBy) - Date.parse(changed.arriveBy!)).toBeLessThan(60_000);
  });

  it('answers a repeated accept the same way after the plan has moved on', async () => {
    const { change, accept, labels } = await drive(...addPharmacy, [propose('p3')]);
    const { accepted } = await change('Add a pharmacy after the gas station');
    await accept(accepted).expect(200);
    // A new answer replaces the plan. The phone may still repeat an accept it got no reply to.
    await change('Never mind the rest', { conversationId: accepted.conversationId });
    const { body } = await accept(accepted).expect(200);
    expect(body.status).toBe('active');
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'pharmacy', 'mall']);
  });

  it('ignores a repeated save or accept that arrives after the trip has changed', async () => {
    const skipPharmacy = proposeKeepingDeadline('p4', {
      destination: { ref: 'p4', label: 'mall', accessibleParking: 'must' },
      stops: [stop('stop_2', ['p2'], { label: 'gas' })],
    });
    const { agent, first, trip, change, accept, labels } = await drive(
      ...addPharmacy,
      skipPharmacy,
    );
    const pharmacy = await change('Add a pharmacy after the gas station');
    await accept(pharmacy.accepted).expect(200);
    await accept((await change('Skip the pharmacy after all')).accepted).expect(200);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);

    // The phone repeats a request it got no answer to, sometimes late.
    await accept(pharmacy.accepted).expect(200);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
    const { body } = await agent
      .post('/api/v1/trips')
      .send({ conversationId: first.conversationId, planId: first.options[0].planId })
      .expect(201);
    expect(body.id).toBe(trip.id);
    expect(await db.select().from(trips)).toHaveLength(1);
  });

  it('never puts an ordinary plan into a trip that is being driven', async () => {
    const { plan, accept, labels } = await drive(
      [geocode('the mall')],
      [propose('p1', { stops: [] })],
    );
    const ordinary = await plan('Take me to the mall');
    if (ordinary.outcome !== 'planned') throw new Error(`Got ${ordinary.outcome}`);
    const { conversationId, options } = ordinary;
    await accept({ conversationId, planId: options[0].planId }).expect(404);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
  });

  it('never applies a change to another trip, or for another user', async () => {
    const { agent, signIn, first, change, accept, labels, trip } = await drive(...addPharmacy);
    const { accepted } = await change('Add a pharmacy');
    // The plan the trip came from was made before the drive.
    await accept({ ...accepted, planId: crypto.randomUUID() }).expect(404);
    await accept({ ...accepted, conversationId: first.conversationId }).expect(404);
    await accept(accepted, crypto.randomUUID()).expect(404);

    const other = await signIn();
    await other.agent.put(`/api/v1/trips/${trip.id}/plan`).send(accepted).expect(404);
    await other
      .send('Add a pharmacy', { drive: { tripId: trip.id, visitedPlaceIds: [] } })
      .expect(404);

    await agent.patch(`/api/v1/trips/${trip.id}`).send({ status: 'completed' }).expect(200);
    await accept(accepted).expect(409);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
  });

  it('builds on the accepted plan in a simulated drive, and leaves the saved trip alone', async () => {
    const { ai, change, driveContext, labels } = await drive(
      ...addPharmacy,
      [propose('p3')],
      [propose('p3')],
    );
    const { accepted } = await change('Add a pharmacy after the gas station');
    const basedOn = { drive: { ...driveContext, basedOn: accepted } };
    // This plan is shown but not accepted, so the next change must not start from it.
    await change('Remove everything', basedOn);
    await change('Something else', basedOn);

    const last = JSON.stringify(ai!.requests.at(-1)!.messages[0]).replaceAll('\\', '');
    expect(last).toContain('"label":"pharmacy"');
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
  });

  it('marks stops as done, and never unmarks them', async () => {
    const { saveProgress, doneLabels } = await drive();
    expect(await doneLabels()).toEqual([]);
    await saveProgress(2).expect(200);
    expect(await doneLabels()).toEqual(['coffee', 'gas']);
    // A late request for an earlier stop, and one for more stops than there are.
    await saveProgress(1).expect(200);
    await saveProgress(9).expect(200);
    expect(await doneLabels()).toEqual(['coffee', 'gas']);
    await saveProgress(0).expect(400);
  });

  it('only saves progress in a trip that is being driven, by the user it belongs to', async () => {
    const { agent, signIn, trip, saveProgress, doneLabels } = await drive();
    const other = await signIn();
    await other.agent.put(`/api/v1/trips/${trip.id}/progress`).send({ stopsDone: 1 }).expect(404);
    await agent.patch(`/api/v1/trips/${trip.id}`).send({ status: 'completed' }).expect(200);
    await saveProgress(1).expect(409);
    expect(await doneLabels()).toEqual([]);
  });

  it('never plans a stop again once it is done, even if the phone leaves it out', async () => {
    const { ai, trip, change, accept, labels, saveProgress, doneLabels } = await drive(
      ...addPharmacy,
    );
    await saveProgress(1).expect(200);
    const behind = { tripId: trip.id, visitedPlaceIds: [] };
    const { accepted } = await change('Add a pharmacy after the gas station', { drive: behind });
    const { currentTrip, alreadyVisited } = contextOf(ai);
    expect(alreadyVisited).toEqual(['coffee']);
    expect(currentTrip.stops).toMatchObject([{ label: 'gas' }]);

    await accept(accepted).expect(200);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'pharmacy', 'mall']);
    expect(await doneLabels()).toEqual(['coffee']);
  });

  it('refuses a change that was planned before one of its stops was done', async () => {
    const { change, accept, labels, saveProgress, doneLabels } = await drive(...addPharmacy);
    const { accepted } = await change('Add a pharmacy after the gas station');
    await saveProgress(2).expect(200);
    await accept(accepted).expect(409);
    expect(await labels()).toEqual(['Simulated address', 'coffee', 'gas', 'mall']);
    expect(await doneLabels()).toEqual(['coffee', 'gas']);
  });

  it('says so when the places of the trip have expired', async () => {
    const { send, driveContext } = await drive();
    await db.update(tripStops).set({ lat: null, lng: null, coordinatesExpireAt: null });
    const { body } = await send('Add a pharmacy', { drive: driveContext }).expect(404);
    expect(body.error.message).toContain('no longer stored');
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
