import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExpiringMap } from '../../src/utils/expiring-map.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('forgets a value after its time, counted from when it was last set', () => {
  const map = new ExpiringMap<number>(1000, 10);
  map.set('a', 1);
  map.set('b', 2);
  vi.advanceTimersByTime(600);
  map.set('a', 3);
  vi.advanceTimersByTime(600);
  expect([map.get('a'), map.get('b')]).toEqual([3, undefined]);
  vi.advanceTimersByTime(600);
  expect(map.get('a')).toBeUndefined();
});

it('drops the oldest values when it is full', () => {
  const map = new ExpiringMap<number>(1000, 2);
  map.set('a', 1);
  map.set('b', 2);
  map.set('a', 3);
  map.set('c', 4);
  expect([map.get('a'), map.get('b'), map.get('c')]).toEqual([3, undefined, 4]);
});
