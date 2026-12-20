import type { TripStatus } from '@wayfinder/shared';
import { and, asc, desc, eq, gte, inArray, lt, lte, ne, type SQL } from 'drizzle-orm';
import { DAY_MS } from '../config/constants.js';
import { db } from '../db/client.js';
import { trips, tripStops, users } from '../db/schema.js';

type NewStop = Omit<typeof tripStops.$inferInsert, 'tripId'>;
type NewPlan = Pick<
  typeof trips.$inferInsert,
  'arriveBy' | 'arriveByStrength' | 'maxDetourMinutes' | 'maxDetourStrength'
> & { planId: string };

/** Everything that came from the maps provider. The user's own labels stay. */
const NO_PLACE = {
  placeId: null,
  placeSource: null,
  lat: null,
  lng: null,
  coordinatesExpireAt: null,
};

async function findOne(where: SQL | undefined) {
  const [trip] = await db.select().from(trips).where(where);
  if (!trip) return undefined;
  const stops = await db
    .select()
    .from(tripStops)
    .where(eq(tripStops.tripId, trip.id))
    .orderBy(asc(tripStops.position));
  return { ...trip, stops };
}

/** Every query about a trip is scoped to a user, so one user can never reach another's trips. */
export const tripModel = {
  async listByUser(userId: string, limit: number) {
    const rows = await db
      .select()
      .from(trips)
      .where(eq(trips.userId, userId))
      .orderBy(desc(trips.createdAt))
      .limit(limit);
    if (rows.length === 0) return [];

    const tripIds = rows.map((trip) => trip.id);
    const stops = await db
      .select()
      .from(tripStops)
      .where(inArray(tripStops.tripId, tripIds))
      .orderBy(asc(tripStops.position));

    return rows.map((trip) => ({ ...trip, stops: stops.filter((s) => s.tripId === trip.id) }));
  },

  findById(userId: string, tripId: string) {
    return findOne(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  },

  findByPlan(userId: string, planId: string) {
    return findOne(and(eq(trips.planId, planId), eq(trips.userId, userId)));
  },

  /** Changes the status only if it is one of `from` at that moment. */
  async updateStatus(userId: string, tripId: string, from: TripStatus[], to: TripStatus) {
    const updated = await db
      .update(trips)
      .set({ status: to })
      .where(and(eq(trips.id, tripId), eq(trips.userId, userId), inArray(trips.status, from)))
      .returning({ id: trips.id });
    return updated.length > 0;
  },

  /**
   * Starts a trip and ends any other that this user had in progress, because nobody drives two
   * trips at once. Does nothing unless the status is one of `from` at that moment.
   */
  async start(userId: string, tripId: string, from: TripStatus[]) {
    return db.transaction(async (tx) => {
      // Trips started at the same moment take turns, so only the last one stays in progress.
      await tx.select().from(users).where(eq(users.id, userId)).for('update');
      const [started] = await tx
        .update(trips)
        .set({ status: 'active' })
        .where(and(eq(trips.id, tripId), eq(trips.userId, userId), inArray(trips.status, from)))
        .returning({ id: trips.id });
      if (!started) return false;

      const ended = await tx
        .update(trips)
        .set({ status: 'cancelled' })
        .where(and(eq(trips.userId, userId), eq(trips.status, 'active'), ne(trips.id, tripId)))
        .returning({ id: trips.id });
      const endedIds = ended.map((trip) => trip.id);
      await tx.update(tripStops).set(NO_PLACE).where(inArray(tripStops.tripId, endedIds));
      return true;
    });
  },

  /** Ends trips in progress that nothing happened to for a day. Their places are gone by then. */
  async endAbandoned() {
    await db
      .update(trips)
      .set({ status: 'cancelled' })
      .where(and(eq(trips.status, 'active'), lt(trips.updatedAt, new Date(Date.now() - DAY_MS))));
  },

  async forgetPlaces(which: { tripId: string } | 'expired') {
    await db
      .update(tripStops)
      .set(NO_PLACE)
      .where(
        which === 'expired'
          ? lt(tripStops.coordinatesExpireAt, new Date())
          : eq(tripStops.tripId, which.tripId),
      );
  },

  /** If two requests race to save one plan, both get the trip that was saved first. */
  async create(userId: string, plan: NewPlan, stops: NewStop[]) {
    await db.transaction(async (tx) => {
      const [trip] = await tx
        .insert(trips)
        .values({ ...plan, userId, status: 'confirmed' })
        .onConflictDoNothing({ target: trips.planId })
        .returning();
      if (!trip) return;
      await tx.insert(tripStops).values(stops.map((stop) => ({ ...stop, tripId: trip.id })));
    });
    return (await tripModel.findByPlan(userId, plan.planId))!;
  },

  /** Marks the stops up to this position as done. Does nothing unless the trip is active. */
  async markDone(userId: string, tripId: string, upTo: number) {
    return db.transaction(async (tx) => {
      const [trip] = await tx
        .update(trips)
        .set({ updatedAt: new Date() })
        .where(and(eq(trips.id, tripId), eq(trips.userId, userId), eq(trips.status, 'active')))
        .returning({ id: trips.id });
      if (!trip) return false;
      await tx
        .update(tripStops)
        .set({ done: true })
        .where(
          and(
            eq(tripStops.tripId, tripId),
            eq(tripStops.kind, 'waypoint'),
            lte(tripStops.position, upTo),
          ),
        );
      return true;
    });
  },

  /**
   * Swaps the stops from the first new position on. Does nothing unless the trip is active, and
   * never replaces a stop that is done.
   */
  async replaceStops(userId: string, tripId: string, plan: NewPlan, stops: NewStop[]) {
    const firstPosition = Math.min(...stops.map((stop) => stop.position));
    const replaced = and(eq(tripStops.tripId, tripId), gte(tripStops.position, firstPosition));
    await db.transaction(async (tx) => {
      // Waits for a stop that is being marked as done at the same moment.
      const [trip] = await tx
        .select()
        .from(trips)
        .where(and(eq(trips.id, tripId), eq(trips.userId, userId), eq(trips.status, 'active')))
        .for('update');
      if (!trip) return;
      const done = await tx
        .select({ id: tripStops.id })
        .from(tripStops)
        .where(and(replaced, eq(tripStops.done, true)));
      if (done.length > 0) return;

      await tx.update(trips).set(plan).where(eq(trips.id, tripId));
      await tx.delete(tripStops).where(replaced);
      await tx.insert(tripStops).values(stops.map((stop) => ({ ...stop, tripId })));
    });
  },

  async deleteOne(userId: string, tripId: string) {
    const deleted = await db
      .delete(trips)
      .where(and(eq(trips.id, tripId), eq(trips.userId, userId)))
      .returning({ id: trips.id });
    return deleted.length > 0;
  },

  async deleteAllByUser(userId: string) {
    await db.delete(trips).where(eq(trips.userId, userId));
  },
};
