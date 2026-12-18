export type LocalTime = { year: number; month: number; day: number; hour: number; minute: number };

/** What the clock on the wall shows at that moment in that time zone. */
export function toLocalTime(date: Date, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

const asUtcMs = ({ year, month, day, hour, minute }: LocalTime) =>
  Date.UTC(year, month - 1, day, hour, minute);

/** The moment a wall clock in that time zone shows this time. */
export function fromLocalTime(local: LocalTime, timeZone: string): Date {
  const wanted = asUtcMs(local);
  let guess = wanted;
  // The second pass corrects the first when the clocks change that day.
  for (let pass = 0; pass < 2; pass++) {
    guess += wanted - asUtcMs(toLocalTime(new Date(guess), timeZone));
  }
  return new Date(guess);
}

/** Such as "16:30". */
export function toClockTime(date: Date, timeZone: string) {
  const { hour, minute } = toLocalTime(date, timeZone);
  return [hour, minute].map((part) => String(part).padStart(2, '0')).join(':');
}
