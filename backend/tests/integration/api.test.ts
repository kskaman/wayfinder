import { MAX_STOPS } from '@wayfinder/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { MAPS_RATE_LIMIT } from '../../src/config/constants.js';
import { db, pool } from '../../src/db/client.js';
import { sessions, trips, tripStops, users } from '../../src/db/schema.js';
import type { MapsProvider } from '../../src/providers/maps/index.js';
import { SimulatedMapsProvider } from '../../src/providers/maps/simulated-maps-provider.js';

/** A maps provider whose every call fails. */
const fail = async () => {
  throw new Error('internal provider detail');
};
const brokenMaps: MapsProvider = {
  source: 'google',
  searchPlaces: fail,
  computeRoute: fail,
  computeTravelTimes: fail,
};

let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  app = createApp({ maps: new SimulatedMapsProvider(), ai: null });
  await db.delete(users);
});
afterAll(() => pool.end());

async function signIn() {
  const agent = request.agent(app);
  const { body } = await agent.post('/api/v1/sessions').expect(201);
  return { agent, userId: body.userId as string };
}

async function addTrip(userId: string, label: string) {
  const [trip] = await db.insert(trips).values({ userId }).returning();
  await db.insert(tripStops).values([
    { tripId: trip!.id, position: 1, kind: 'destination', label },
    { tripId: trip!.id, position: 0, kind: 'origin', label: 'Home' },
  ]);
  return trip!.id;
}

describe('sessions', () => {
  it('sets an HttpOnly cookie and stores only a hash of the token', async () => {
    const response = await request(app).post('/api/v1/sessions').expect(201);
    const cookie = response.headers['set-cookie']![0]!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');

    const token = cookie.split(/[=;]/)[1]!;
    const [session] = await db.select().from(sessions);
    expect(session!.tokenHash).not.toBe(token);
  });

  it('reuses a valid session', async () => {
    const { agent, userId } = await signIn();
    const { body } = await agent.post('/api/v1/sessions').expect(200);
    expect(body.userId).toBe(userId);
  });

  it('rejects an expired session', async () => {
    const { agent, userId } = await signIn();
    await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.userId, userId));
    const { body } = await agent.get('/api/v1/trips').expect(401);
    expect(body.error.code).toBe('UNAUTHENTICATED');
  });

  it('blocks places and trips without a session', async () => {
    await request(app).get('/api/v1/trips').expect(401);
    await request(app).post('/api/v1/places/search').send({ query: 'mall' }).expect(401);
    await request(app).post('/api/v1/directions').send({}).expect(401);
  });
});

describe('place search', () => {
  it('labels simulated results as simulated', async () => {
    const { agent } = await signIn();
    const { body } = await agent
      .post('/api/v1/places/search')
      .send({ query: 'the mall' })
      .expect(200);
    expect(body.source).toBe('simulated');
    expect(body.places).toHaveLength(2);
  });

  it.each([{ query: ' ' }, { query: 'mall', near: { lat: 91, lng: 0 } }, { query: 'a', url: 'x' }])(
    'rejects invalid input %j',
    async (input) => {
      const { agent } = await signIn();
      const { body } = await agent.post('/api/v1/places/search').send(input).expect(400);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    },
  );

  it('hides provider errors from the user', async () => {
    app = createApp({ maps: brokenMaps, ai: null });
    const { agent } = await signIn();
    const { body } = await agent
      .post('/api/v1/places/search')
      .send({ query: 'mall' })
      .expect(503);
    expect(body.error.code).toBe('MAPS_UNAVAILABLE');
    expect(JSON.stringify(body)).not.toContain('internal provider detail');
  });

  it('limits how often a client can search', async () => {
    const { agent } = await signIn();
    const search = () => agent.post('/api/v1/places/search').send({ query: 'mall' });
    for (let i = 0; i < MAPS_RATE_LIMIT.limit; i++) await search().expect(200);
    const { body } = await search().expect(429);
    expect(body.error.code).toBe('RATE_LIMITED');
  });
});

describe('directions', () => {
  const origin = { lat: 47.56, lng: -52.71 };
  const fuel = { location: { lat: 47.558, lng: -52.728 }, wheelchairAccessibleParking: true };
  const mall = { location: { lat: 47.571, lng: -52.741 }, wheelchairAccessibleParking: null };

  async function getDirections(body: object) {
    const { agent } = await signIn();
    return agent.post('/api/v1/directions').send(body);
  }

  it('returns one leg per stop, with totals that add up', async () => {
    const { status, body } = await getDirections({ origin, stops: [fuel, mall] });
    expect(status).toBe(200);
    expect(body.source).toBe('simulated');
    expect(body.route.trafficIncluded).toBe(false);
    expect(body.route.legs).toHaveLength(2);
    expect(body.route.durationS).toBe(
      body.route.legs[0].durationS + body.route.legs[1].durationS,
    );
  });

  it.each([
    { parking: true, required: true, expected: 'met' },
    { parking: false, required: true, expected: 'not_met' },
    { parking: null, required: true, expected: 'not_confirmed' },
    { parking: null, required: false, expected: 'not_required' },
  ])('reports parking $parking, required $required as $expected', async (example) => {
    const stop = {
      ...mall,
      wheelchairAccessibleParking: example.parking,
      accessibleParkingRequired: example.required,
    };
    const { body } = await getDirections({ origin, stops: [stop] });
    expect(body.stops).toEqual([{ accessibleParking: example.expected }]);
  });

  it('says so when no road connects the places', async () => {
    const overseas = { ...mall, location: { lat: 51.5, lng: -0.12 } };
    const { status, body } = await getDirections({ origin, stops: [overseas] });
    expect(status).toBe(422);
    expect(body.error.code).toBe('NO_ROUTE');
  });

  it.each([
    { origin, stops: [] },
    { origin, stops: Array(MAX_STOPS + 1).fill(fuel) },
    { origin: { lat: 91, lng: 0 }, stops: [fuel] },
    { origin, stops: [{ ...fuel, durationS: 5 }] },
  ])('rejects invalid input %#', async (input) => {
    expect((await getDirections(input)).status).toBe(400);
  });

  it('hides provider errors from the user', async () => {
    app = createApp({ maps: brokenMaps, ai: null });
    const { status, body } = await getDirections({ origin, stops: [fuel] });
    expect(status).toBe(503);
    expect(JSON.stringify(body)).not.toContain('internal provider detail');
  });
});

describe('trip history', () => {
  it('lists stops in travel order', async () => {
    const { agent, userId } = await signIn();
    await addTrip(userId, 'Mall');
    const { body } = await agent.get('/api/v1/trips').expect(200);
    expect(body.trips[0].stops.map((s: { label: string }) => s.label)).toEqual(['Home', 'Mall']);
  });

  it("never shows or deletes another user's trip", async () => {
    const owner = await signIn();
    const other = await signIn();
    const tripId = await addTrip(owner.userId, 'Mall');

    expect((await other.agent.get('/api/v1/trips')).body.trips).toEqual([]);
    await other.agent.delete(`/api/v1/trips/${tripId}`).expect(404);
    await other.agent.delete('/api/v1/trips').expect(204);
    expect((await owner.agent.get('/api/v1/trips')).body.trips).toHaveLength(1);
  });

  it('deletes one trip together with its stops', async () => {
    const { agent, userId } = await signIn();
    const tripId = await addTrip(userId, 'Mall');
    await addTrip(userId, 'Pharmacy');

    await agent.delete(`/api/v1/trips/${tripId}`).expect(204);
    expect((await agent.get('/api/v1/trips')).body.trips).toHaveLength(1);
    expect(await db.select().from(tripStops).where(eq(tripStops.tripId, tripId))).toEqual([]);
  });

  it('rejects a trip id that is not a UUID', async () => {
    const { agent } = await signIn();
    await agent.delete('/api/v1/trips/1').expect(400);
  });
});

describe('platform', () => {
  it('tells the frontend which maps provider is in use', async () => {
    const { body } = await request(app).get('/api/v1/config').expect(200);
    expect(body).toEqual({ mapsProvider: 'simulated' });
  });

  it('reports health', async () => {
    const { body } = await request(app).get('/api/v1/health').expect(200);
    expect(body).toEqual({ status: 'ok', database: 'up' });
  });

  it('answers malformed JSON with a 400', async () => {
    const response = await request(app)
      .post('/api/v1/sessions')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(response.status).toBe(400);
  });

  it('connects with a role that cannot change tables', async () => {
    await expect(pool.query('DROP TABLE trips')).rejects.toThrow(/must be owner/);
    await expect(pool.query('CREATE TABLE sneaky (id int)')).rejects.toThrow(/permission denied/);
  });
});
