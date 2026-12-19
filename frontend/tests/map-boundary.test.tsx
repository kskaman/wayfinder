import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MapBoundary } from '../src/components/map/MapBoundary';

it('keeps the page when the map breaks', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const BrokenMap = () => {
    throw new Error('Invalid value');
  };
  render(
    <>
      <MapBoundary>
        <BrokenMap />
      </MapBoundary>
      <p>Next stop</p>
    </>,
  );
  expect(screen.getByText('The map stopped working')).toBeTruthy();
  expect(screen.getByText('Next stop')).toBeTruthy();
});
