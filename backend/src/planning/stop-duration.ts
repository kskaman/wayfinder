/** Our own assumptions, not provider data. Users are told so and can change them. */
const DEFAULT_MINUTES = { fuel: 10, coffee: 10, pharmacy: 15, other: 15 };

export const STOP_CATEGORIES = ['fuel', 'coffee', 'pharmacy', 'other'] as const;
export type StopCategory = (typeof STOP_CATEGORIES)[number];
export type StopDuration = { seconds: number; assumed: boolean };

export function estimateStopDuration(category: StopCategory, userMinutes: number | null): StopDuration {
  return {
    seconds: (userMinutes ?? DEFAULT_MINUTES[category]) * 60,
    assumed: userMinutes === null,
  };
}
