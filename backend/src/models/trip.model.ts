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
