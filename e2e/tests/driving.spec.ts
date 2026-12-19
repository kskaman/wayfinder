import type { BrowserContext, Page } from '@playwright/test';
import { geocode, propose, search, stop } from '../../backend/tests/helpers/scripted-ai.js';
import { askFor, expect, itinerary, press, say, test, type Replies } from '../app.js';

const GAS = { latitude: 47.558, longitude: -52.728 };
const PHARMACY = { latitude: 47.566, longitude: -52.733 };
const MALL = { latitude: 47.571, longitude: -52.741 };

const planGasAndMall: Replies = [
  [geocode('the mall'), search('gas')],
  [
    propose('p1', {
      stops: [stop('gas', ['p3'])],
      arriveBy: { time: null, minutesFromNow: 90, strength: 'must' },
    }),
  ],
];

async function saveTrip(page: Page, url: string) {
  await askFor(page, url, 'Take me to the mall within 90 minutes, and stop for gas');
  await press(page, 'Save for later');
  await page.getByRole('link', { name: 'Start trip' }).click();
}

const moveTo = (context: BrowserContext, place: typeof GAS) =>
  context.setGeolocation({ ...place, accuracy: 10 });

test('adds a pharmacy on the road, keeps the deadline, and drives to the end', async ({
  context,
  page,
  startApp,
}) => {
  const { url, ai } = await startApp([
    ...planGasAndMall,
    [search('pharmacy')],
    [
      propose('p2', {
        stops: [stop('gas', ['p1']), stop('pharmacy', ['p3'])],
        order: [{ before: 'gas', after: 'pharmacy', strength: 'must' }],
        arriveBy: { time: null, minutesFromNow: 90, strength: 'must' },
      }),
    ],
  ]);
  await saveTrip(page, url);
  await press(page, 'Start driving');
  await expect(page.getByText('Next stop')).toBeVisible();
  await expect(page.getByText(/^In time for/)).toBeVisible();

  await press(page, 'Change trip');
  await say(
    page,
    'What should change?',
    'Add a pharmacy after the gas station, but keep my arrival deadline',
  );
  await expect(itinerary(page)).toHaveText([/Sample Pharmacy/]);
  await press(page, 'Use this trip');
  await expect(page.getByRole('listitem')).toHaveText([/gas/, /pharmacy/, /mall/]);
  await expect(page.getByText(/^In time for/)).toBeVisible();
  // The model was told the deadline from the saved trip, not only the new sentence.
  expect(ai.requests[2]!.messages[0]).toMatchObject({
    text: expect.stringMatching(/"arriveBy":\{"time":"\d\d:\d\d"/),
  });

  await moveTo(context, GAS);
  await expect(page.getByRole('dialog', { name: 'You have reached gas' })).toBeVisible();
  await press(page, 'Mark done and continue');
  await expect(page.getByText('Next stop')).toBeVisible();

  // The database knows that the stop is done, so it is never planned again.
  const readTrip = async () =>
    (await (await page.request.get(`${url}/api/v1/trips`)).json()).trips[0].stops;
  await expect
    .poll(readTrip)
    .toMatchObject([
      { done: false },
      { label: 'gas', done: true },
      { label: 'pharmacy', done: false },
      { label: 'mall', done: false },
    ]);

  // Closing the page loses neither the change nor the progress.
  await page.reload();
  await press(page, 'Continue driving');
  await expect(page.getByRole('listitem')).toHaveText([/gas.*Done/, /pharmacy/, /mall/]);
  await moveTo(context, PHARMACY);
  const arrival = page.getByRole('dialog', { name: 'You have reached pharmacy' });
  await expect(arrival).toBeVisible();
  // Escape means "not yet". The stop can still be finished from the page.
  await page.keyboard.press('Escape');
  await expect(arrival).toBeHidden();
  await expect(page.getByText('You are at')).toBeVisible();
  await press(page, 'Mark done and continue');
  await moveTo(context, MALL);
  await expect(page.getByText('You have arrived')).toBeVisible();

  await page.getByRole('link', { name: 'See your trips' }).click();
  await expect(page.getByText('Start → gas → pharmacy → mall')).toBeVisible();
  await expect(page.getByText(/^Completed/)).toBeVisible();
});

test('finds a new route after a wrong turn in a simulated drive', async ({ page, startApp }) => {
  const { url } = await startApp(planGasAndMall);
  await saveTrip(page, url);
  await press(page, 'Start simulated drive');
  await expect(page.getByText('Simulated drive', { exact: true })).toBeVisible();
  await expect(page.getByText('Next stop')).toBeVisible();
  await press(page, 'Take a wrong turn');
  await expect(page.getByText(/New route found/)).toBeVisible({ timeout: 20_000 });
  await press(page, 'Stop simulation');

  // The saved trip was never started.
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByText(/^Saved/)).toBeVisible();
});

test('starts a trip straight from the plan, and saves it once', async ({ page, startApp }) => {
  const { url } = await startApp(planGasAndMall);
  await askFor(page, url, 'Take me to the mall within 90 minutes, and stop for gas');
  // In view without scrolling, on a phone too.
  await expect(page.getByRole('button', { name: 'Start trip now' })).toBeInViewport({ ratio: 1 });
  expect((await (await page.request.get(`${url}/api/v1/trips`)).json()).trips).toEqual([]);

  await press(page, 'Start trip now');
  await press(page, 'Start driving');
  await expect(page.getByText('Next stop')).toBeVisible();
  const { trips } = await (await page.request.get(`${url}/api/v1/trips`)).json();
  expect(trips).toMatchObject([{ status: 'active' }]);
});

test('drives the road that the user picked, until the trip is opened from the history', async ({
  page,
  startApp,
}) => {
  const { url } = await startApp(planGasAndMall);
  await askFor(page, url, 'Take me to the mall within 90 minutes, and stop for gas');
  await expect(page.getByRole('radio', { name: /^Best/ })).toBeChecked();
  await page.getByText('Route 2').click();
  await expect(page.getByRole('radio', { name: /^Route 2/ })).toBeChecked();

  const sentRoads = async () => {
    const request = page.waitForRequest(/\/directions$/);
    await page.getByRole('button', { name: /^(Start|Continue) driving$/ }).click();
    const response = (await (await request).response())!;
    expect(response.status()).toBe(200);
    return (await request).postDataJSON().roads;
  };
  await press(page, 'Start trip now');
  expect(await sentRoads()).toHaveLength(2);
  await expect(page.getByText('Next stop')).toBeVisible();

  await page.getByRole('link', { name: 'History' }).click();
  await page.getByRole('link', { name: /Continue|Start trip|Drive/ }).click();
  expect(await sentRoads()).toBeUndefined();
});

test("never shows one user's trips to another", async ({ browser, page, startApp }) => {
  const { url } = await startApp(planGasAndMall);
  await saveTrip(page, url);
  await expect(page.getByRole('heading', { name: 'Drive this trip' })).toBeVisible();
  const tripUrl = page.url();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(tripUrl);
  await expect(stranger.getByRole('heading', { name: 'Drive this trip' })).toBeHidden();
  await expect(stranger.getByText(/not found|does not exist/i)).toBeVisible();
  await stranger.goto(`${url}/history`);
  await expect(stranger.getByText('No saved trips.')).toBeVisible();
  await stranger.context().close();
});
