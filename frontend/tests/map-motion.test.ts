import { expect, it } from 'vitest';
import {
  circleAround,
  findLabelSpot,
  shareDone,
  turnBetween,
} from '../src/components/map/map-motion';
import { distanceM } from '../src/driving/route-progress';

it('never moves backwards when a frame is older than the movement', () => {
  expect(shareDone(1000, 700, 985)).toBe(0);
  expect(shareDone(1000, 700, 1350)).toBe(0.5);
  expect(shareDone(1000, 700, 5000)).toBe(1);
  expect(shareDone(1000, 0, 985)).toBe(1);
});

it('turns the short way round', () => {
  expect(turnBetween(350, 10)).toBe(20);
  expect(turnBetween(10, 350)).toBe(-20);
  // The map can already have turned more than once.
  expect(turnBetween(725, 0)).toBe(-5);
});

it('draws a closed circle of the right size', () => {
  const center = { lat: 47.56, lng: -52.71 };
  const circle = circleAround(center, 200);
  for (const point of circle) expect(distanceM(center, point)).toBeCloseTo(200, -1);
  expect(distanceM(circle[0]!, circle.at(-1)!)).toBeLessThan(0.01);
});

it('labels a route where it is away from the other routes and the pins', () => {
  const at = (lat: number, lng: number) => ({ lat, lng });
  const straight = [at(0, 0), at(0, 0.01), at(0, 0.02), at(0, 0.03)];
  const detour = [at(0, 0), at(0.01, 0.01), at(0.02, 0.02), at(0, 0.03)];
  expect(findLabelSpot(detour, [straight], [])).toEqual(at(0.02, 0.02));
  expect(findLabelSpot(detour, [straight], [at(0.02, 0.021)])).toEqual(at(0.01, 0.01));
});
