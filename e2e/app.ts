// First, because it points the API at the test database before the API reads its settings.
import '../backend/tests/helpers/env.js';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page } from '@playwright/test';
import type { Coordinates, Place, PlaceSearchRequest } from '@wayfinder/shared';
import express from 'express';
import { createApp } from '../backend/src/app.js';
import { pool } from '../backend/src/db/client.js';
import { SimulatedMapsProvider } from '../backend/src/providers/maps/simulated-maps-provider.js';
import { ScriptedAi } from '../backend/tests/helpers/scripted-ai.js';

const page = fileURLToPath(new URL('dist/', import.meta.url));

/** Made-up places that a test can break, or plant text in. */
class TestMaps extends SimulatedMapsProvider {
  isDown = false;
  renamed: Record<string, string> = {};

  override async searchPlaces(request: PlaceSearchRequest): Promise<Place[]> {
    this.checkIsUp();
    const places = await super.searchPlaces(request);
    return places.map((place) => ({ ...place, name: this.renamed[place.name] ?? place.name }));
  }

  override async computeTravelTimes(from: Coordinates[], to: Coordinates[]) {
    this.checkIsUp();
    return super.computeTravelTimes(from, to);
  }

  override async computeRoute(points: Coordinates[], roads?: Coordinates[][]) {
    this.checkIsUp();
    return super.computeRoute(points, roads);
  }

  private checkIsUp() {
    if (this.isDown) throw new Error('The maps service is down');
  }
}

export type Replies = ConstructorParameters<typeof ScriptedAi>[0];
type App = { url: string; maps: TestMaps; ai: ScriptedAi };
type Fixtures = { startApp: (replies: Replies) => Promise<App> };

/**
 * Every test gets its own copy of the whole app on a free port: the real page, API and
 * database, with scripted AI replies and made-up maps. Nothing can reach the internet.
 */
export const test = base.extend<Fixtures, { database: void }>({
  startApp: async ({ context, page: tab }, use) => {
    const closers: (() => void)[] = [];
    const problems: string[] = [];
    tab.on('pageerror', (error) => problems.push(String(error)));
    await context.route(
      (url) => url.hostname !== 'localhost',
      (route) => {
        problems.push(`Request to ${route.request().url()}`);
        return route.abort();
      },
    );

    await use(async (replies) => {
      const maps = new TestMaps();
      const ai = new ScriptedAi(replies);
      const server = express()
        .use(express.static(page))
        .get(/^\/(history|trips\/.*)?$/, (_req, res) => res.sendFile('index.html', { root: page }))
        .use(createApp({ maps, ai }))
        .listen(0, 'localhost');
      await new Promise((resolve) => server.once('listening', resolve));
      closers.push(() => {
        server.closeAllConnections();
        server.close();
      });
      return { url: `http://localhost:${(server.address() as AddressInfo).port}`, maps, ai };
    });

    closers.forEach((close) => close());
    expect(problems).toEqual([]);
  },
  database: [
    async ({}, use) => {
      await use();
      await pool.end();
    },
    { scope: 'worker', auto: true },
  ],
});

export { expect };

export const press = (tab: Page, name: string) => tab.getByRole('button', { name }).click();

/** Opens the app, shares the location, and sends the request as a user would type it. */
export async function askFor(tab: Page, url: string, request: string) {
  await tab.goto(url);
  await press(tab, 'Use my current location');
  await expect(tab.getByText('Accurate to about 10 m')).toBeVisible();
  await say(tab, 'Where are you going?', request);
}

export async function say(tab: Page, label: string, text: string) {
  await tab.getByLabel(label).fill(text);
  await tab.getByLabel(label).press('Enter');
}

/** What the trip on screen visits, in order, without the start. */
export const itinerary = (tab: Page) =>
  tab
    .getByRole('region', { name: 'Your trip' })
    .getByRole('listitem')
    .filter({ hasText: 'Sample' });
