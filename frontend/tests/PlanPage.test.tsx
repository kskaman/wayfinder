import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PlanPage } from '../src/pages/PlanPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderWithLocation(getCurrentPosition: Geolocation['getCurrentPosition']) {
  vi.stubGlobal('fetch', async () => Response.json({ mapsProvider: 'simulated' }));
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlanPage />
    </QueryClientProvider>,
  );
}

it('does not ask for the location until the user chooses to share it', () => {
  const getCurrentPosition = vi.fn();
  renderWithLocation(getCurrentPosition);
  expect(getCurrentPosition).not.toHaveBeenCalled();
});

it('offers a typed starting place when location access is denied', async () => {
  renderWithLocation((_success, failure) => failure?.({ code: 1 } as GeolocationPositionError));

  await userEvent.click(screen.getByRole('button', { name: 'Use my current location' }));

  expect(screen.getByRole('status').textContent).toContain('Location access is blocked');
  expect(screen.getByRole('textbox', { name: 'Starting place' })).toBeTruthy();
});

it('shows the accuracy once located', async () => {
  renderWithLocation((success) =>
    success({ coords: { latitude: 47.56, longitude: -52.71, accuracy: 18.4 } } as GeolocationPosition),
  );

  await userEvent.click(screen.getByRole('button', { name: 'Use my current location' }));

  expect(screen.getByText('Accurate to about 18 m')).toBeTruthy();
});
