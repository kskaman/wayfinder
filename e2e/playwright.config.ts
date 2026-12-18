import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  globalSetup: './global-setup.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // A test that only passes the second time hides a problem.
  retries: 0,
  reporter: 'list',
  use: {
    // Uses the Chrome that is already installed, so there is no browser to download.
    channel: 'chrome',
    geolocation: { latitude: 47.5615, longitude: -52.7126, accuracy: 10 },
    permissions: ['geolocation'],
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
});
