/** Our own assumptions, not provider data. Users are told so and can change them. */
const DEFAULT_MINUTES = { fuel: 10, coffee: 10, pharmacy: 15, other: 15 } as const;

export type StopCategory = keyof typeof DEFAULT_MINUTES;
export type StopDuration = { seconds: number; assumed: boolean };

export function estimateStopDuration(category: StopCategory, userMinutes?: number): StopDuration {
  return {
    seconds: (userMinutes ?? DEFAULT_MINUTES[category]) * 60,
    assumed: userMinutes === undefined,
  };
}
