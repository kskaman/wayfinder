import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { pino } from 'pino';
import request from 'supertest';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { describe, expect, it } from 'vitest';
import { db, pool } from '../../src/db/client.js';
import { tripStops } from '../../src/db/schema.js';
import { requestLoggerOptions } from '../../src/middleware/request-logger.js';
import { AppError } from '../../src/utils/app-error.js';
import { describeError } from '../../src/utils/describe-error.js';

const stop = {
  tripId: '00000000-0000-4000-8000-000000000000',
  position: 1,
  kind: 'waypoint' as const,
  label: 'my secret clinic',
  lat: 47.12345,
  lng: -52.54321,
  coordinatesExpireAt: new Date(),
};
const failedQuery = (database = db) =>
  database
    .insert(tripStops)
    .values(stop)
    .then(
      () => expect.unreachable(),
      (error: unknown) => error,
    );

const expectNoPersonalData = (logged: string) => {
  expect(logged).not.toContain(stop.label);
  expect(logged).not.toContain(String(stop.lat));
  expect(logged).not.toContain(stop.tripId);
};

describe('what is logged about an error', () => {
  it('leaves out the values of a query that the database refused', async () => {
    const error = await failedQuery();
    expect(String(error)).toContain(stop.label);

    const logged = JSON.stringify(
      describeError(new AppError('INTERNAL_ERROR', 'Oops', { cause: error })),
    );
    expectNoPersonalData(logged);
    // Foreign key violation: still enough to find the cause.
    expect(logged).toContain('23503');
    expect(logged).toContain('describe-error.test.ts');
  });

  it("leaves out PostgreSQL's own message, which can quote a value", async () => {
    const error = await pool.query('select $1::text::uuid', [stop.label]).catch((e: unknown) => e);
    expect(String(error)).toContain(stop.label);
    expectNoPersonalData(JSON.stringify(describeError(error)));
  });

  it('leaves them out when the database cannot be reached', async () => {
    const unreachable = new pg.Pool({ connectionString: 'postgres://x:y@127.0.0.1:1/none' });
    expectNoPersonalData(
      JSON.stringify(describeError(await failedQuery(drizzle(unreachable) as never))),
    );
  });

  it('keeps the message of other errors', () => {
    const error = new Error('TomTom Search responded with HTTP 403');
    expect(describeError(error)).toMatchObject({ type: 'Error', message: error.message });
  });

  it('is used for errors in a request', async () => {
    const error = await failedQuery();
    const lines: string[] = [];
    const logger = pino({}, { write: (line) => void lines.push(line) });
    const app = express()
      .use(pinoHttp({ ...requestLoggerOptions, logger }))
      .get('/', (req, res) => {
        req.log.error({ err: error }, 'Request failed');
        res.status(500).end();
      });
    await request(app).get('/');
    expectNoPersonalData(lines.join());
    expect(lines.join()).toContain('23503');
  });
});
