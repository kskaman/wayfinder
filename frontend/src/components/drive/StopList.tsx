import type { DriveStop } from '../../driving/route-progress';

/** Addresses are not stored with a trip, so stops are listed by what the user calls them. */
export const StopList = ({ stops, nextNumber }: { stops: DriveStop[]; nextNumber: number }) => (
  <ol className="space-y-2">
    {stops.map(({ number, label }) => {
      const isDone = number < nextNumber;
      return (
        <li key={number} className={`flex items-center gap-3 ${isDone ? 'text-muted' : ''}`}>
          <span
            aria-hidden="true"
            className={`grid size-7 shrink-0 place-content-center rounded-full text-sm font-bold text-white ${
              isDone ? 'bg-muted' : 'bg-sign'
            }`}
          >
            {isDone ? '✓' : number}
          </span>
          <span className="font-semibold first-letter:uppercase">{label}</span>
          {isDone && <span className="text-sm">Done</span>}
        </li>
      );
    })}
  </ol>
);
