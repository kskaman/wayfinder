import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { MapLayout } from '../src/components/layout/MapLayout';
import type { MapContent } from '../src/components/map/map-config';
import { MapStage, useShowOnMap } from '../src/components/map/MapStage';

const loaded = vi.fn();
vi.mock('../src/components/map/MapView', () => ({
  MapView: ({ points }: MapContent) => {
    useEffect(() => loaded(), []);
    return <p data-testid="map">{points.map(({ title }) => title).join()}</p>;
  },
}));
afterEach(cleanup);

const showing = (title: string): MapContent => ({
  points: [{ id: title, kind: 'stop', title, location: { lat: 47.56, lng: -52.71 } }],
});
const PLAN = showing('Plan pin');
const DRIVE = showing('Drive pin');

function History() {
  useShowOnMap(null);
  return <Link to="/drive">Drive</Link>;
}

it('loads the map once, when a page first needs it, and keeps it while pages change', async () => {
  render(
    <MemoryRouter initialEntries={['/history']}>
      <MapStage>
        <Routes>
          <Route path="/history" element={<History />} />
          <Route
            path="/drive"
            element={<MapLayout map={DRIVE}>{<Link to="/loading">Next</Link>}</MapLayout>}
          />
          <Route path="/loading" element={<MapLayout>{<Link to="/plan">Plan</Link>}</MapLayout>} />
          <Route
            path="/plan"
            element={<MapLayout map={PLAN}>{<Link to="/history">History</Link>}</MapLayout>}
          />
        </Routes>
      </MapStage>
    </MemoryRouter>,
  );
  const follow = (name: string) => userEvent.click(screen.getByRole('link', { name }));
  const map = () => screen.getByTestId('map');
  expect(screen.queryByTestId('map')).toBeNull();

  await follow('Drive');
  expect(map().textContent).toBe('Drive pin');
  // A page that is still loading leaves the map alone.
  await follow('Next');
  expect(map().textContent).toBe('Drive pin');
  await follow('Plan');
  expect(map().textContent).toBe('Plan pin');
  await follow('History');
  expect(map().parentElement!.className).toContain('invisible');
  await follow('Drive');
  expect(map().parentElement!.className).not.toContain('invisible');

  expect(loaded).toHaveBeenCalledOnce();
});
