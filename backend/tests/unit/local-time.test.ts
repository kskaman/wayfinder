import { expect, it } from 'vitest';
import { fromLocalTime, toLocalTime } from '../../src/utils/local-time.js';

const at = (month: number, day: number, hour: number, minute = 0) => ({
  year: 2026,
  month,
  day,
  hour,
  minute,
});

it.each([
  ['winter', at(12, 18, 16, 30), '2026-12-18T20:00:00.000Z'],
  ['summer', at(7, 1, 16, 30), '2026-07-01T19:00:00.000Z'],
  ['midnight', at(12, 18, 0), '2026-12-18T03:30:00.000Z'],
  ['just after the clocks go forward', at(3, 8, 3, 30), '2026-03-08T06:00:00.000Z'],
])('converts a local time in %s and back', (_name, local, utc) => {
  const date = fromLocalTime(local, 'America/St_Johns');
  expect(date.toISOString()).toBe(utc);
  expect(toLocalTime(date, 'America/St_Johns')).toEqual(local);
});
