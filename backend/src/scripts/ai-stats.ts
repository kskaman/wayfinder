import { sql } from 'drizzle-orm';
import { db, pool } from '../db/client.js';
import { evaluationEvents as events } from '../db/schema.js';

/** Shows how the AI has been doing in real use. The events hold no text from users. */

const seconds = (fraction: number) =>
  sql<number>`round((percentile_cont(${sql.raw(String(fraction))}) within group (order by ${events.latencyMs}) / 1000)::numeric, 1)::float`;

const rows = await db
  .select({
    step: events.step,
    model: events.model,
    prompt: events.promptVersion,
    calls: sql<number>`count(*)::int`,
    failed: sql<number>`(count(*) filter (where ${events.outcome} = 'failure'))::int`,
    errors: sql<string>`coalesce(string_agg(distinct ${events.errorCode}, ', '), '')`,
    middleS: seconds(0.5),
    p95S: seconds(0.95),
    usd: sql<number>`coalesce(sum(${events.costUsd}), 0)::float`,
  })
  .from(events)
  .groupBy(events.step, events.model, events.promptVersion)
  .orderBy(events.step);

/** A message can take several calls. This is how long the user waited for the AI in all. */
const { rows: messages } = await db.execute(sql`
  select model, count(*)::int as messages,
    round((percentile_cont(0.5) within group (order by ms) / 1000)::numeric, 1)::float as "middleS",
    round((percentile_cont(0.95) within group (order by ms) / 1000)::numeric, 1)::float as "p95S",
    round(avg(usd), 4)::float as "usdEach"
  from (
    select ${events.model} as model, sum(${events.latencyMs}) as ms, sum(${events.costUsd}) as usd
    from ${events}
    where ${events.step} = 'ai_call'
    group by ${events.traceId}, ${events.model}
  ) as per_message
  group by model
  order by model`);

if (rows.length === 0) console.log('No AI events yet. Plan a trip by text first.');
else {
  console.table(rows);
  console.log('Per message, AI only:');
  console.table(messages);
}
await pool.end();
