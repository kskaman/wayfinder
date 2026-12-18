import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { trips, tripStops } from '../db/schema.js';

/** Every query is scoped to a user, so one user can never reach another's trips. */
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

  async findByPlan(userId: string, planId: string) {
    const [trip] = await db
      .select()
      .from(trips)
      .where(and(eq(trips.planId, planId), eq(trips.userId, userId)));
    if (!trip) return undefined;
    const stops = await db
      .select()
      .from(tripStops)
      .where(eq(tripStops.tripId, trip.id))
      .orderBy(asc(tripStops.position));
    return { ...trip, stops };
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
