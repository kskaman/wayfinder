import { db } from '../db/client.js';
import { evaluationEvents } from '../db/schema.js';

export type EvaluationEvent = typeof evaluationEvents.$inferInsert;

export const evaluationEventModel = {
  async addMany(events: EvaluationEvent[]) {
    if (events.length > 0) await db.insert(evaluationEvents).values(events);
  },
};
