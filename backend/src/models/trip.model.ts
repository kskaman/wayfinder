import type { TripStatus } from '@wayfinder/shared';
import { and, asc, desc, eq, inArray, lt, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { trips, tripStops } from '../db/schema.js';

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

  /** Providers do not allow coordinates to be kept for longer than 30 days. */
  async clearExpiredCoordinates() {
    await db
      .update(tripStops)
      .set({ lat: null, lng: null, coordinatesExpireAt: null })
      .where(lt(tripStops.coordinatesExpireAt, new Date()));
  },

  /** If two requests race to save one plan, both get the trip that was saved first. */
  async create(
    userId: string,
    { planId, arriveBy }: { planId: string; arriveBy: Date | null },
    stops: Omit<typeof tripStops.$inferInsert, 'tripId'>[],
  ) {
    await db.transaction(async (tx) => {
      const [trip] = await tx
        .insert(trips)
        .values({ userId, planId, arriveBy, status: 'confirmed' })
        .onConflictDoNothing({ target: trips.planId })
        .returning();
      if (!trip) return;
      await tx.insert(tripStops).values(stops.map((stop) => ({ ...stop, tripId: trip.id })));
    });
    return (await tripModel.findByPlan(userId, planId))!;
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
