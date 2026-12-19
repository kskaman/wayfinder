import { and, eq, gt, notInArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { sessions, users } from '../db/schema.js';

export const sessionModel = {
  createWithNewUser(tokenHash: string, expiresAt: Date) {
    return db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({}).returning();
      const [session] = await tx
        .insert(sessions)
        .values({ userId: user!.id, tokenHash, expiresAt })
        .returning();
      return session!;
    });
  },

  findActive(tokenHash: string) {
    return db.query.sessions.findFirst({
      where: and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())),
    });
  },

  /** Nobody can reach these users any more. Their sessions and trips are deleted with them. */
  async deleteExpiredUsers() {
    const active = db
      .select({ userId: sessions.userId })
      .from(sessions)
      .where(gt(sessions.expiresAt, new Date()));
    await db.delete(users).where(notInArray(users.id, active));
  },
};
