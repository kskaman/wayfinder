import { Check, ListChecks } from 'lucide-react';
import type { DriveStop } from '../../driving/route-progress';
import { Eyebrow } from '../ui/Eyebrow';

const DRIVEN = 'border-accent';
const AHEAD = 'border-dashed border-ink/25';

/** Addresses are not stored with a trip, so stops are listed by what the user calls them. */
export function StopList({ stops, nextNumber }: { stops: DriveStop[]; nextNumber: number }) {
  const doneCount = stops.filter(({ number }) => number < nextNumber).length;
  const total = `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}`;
  return (
    <div className="space-y-3">
      <Eyebrow icon={ListChecks}>{doneCount ? `${doneCount} of ${total} done` : total}</Eyebrow>
      <ol className="flex">
        {stops.map(({ number, label }) => {
          const isDone = number < nextNumber;
          return (
            <li
              key={number}
              className={`group relative flex min-w-0 flex-1 flex-col gap-1.5 last:not-first:max-w-2/5 last:not-first:flex-none last:not-first:items-end last:not-first:text-right ${
                isDone ? 'text-muted' : ''
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-3.25 right-0 left-8 border-t-2 group-last:hidden ${
                  number + 1 < nextNumber ? DRIVEN : AHEAD
                }`}
              />
              {/* The last name can be wider than its circle, so the line goes on above it. */}
              <span
                aria-hidden="true"
                className={`absolute top-3.25 right-8 left-0 hidden border-t-2 group-last:group-not-first:block ${
                  isDone ? DRIVEN : AHEAD
                }`}
              />
              <span
                aria-hidden="true"
                className={`grid size-7 shrink-0 place-content-center rounded-full text-sm font-bold ${
                  isDone
                    ? 'bg-accent text-white'
                    : number === nextNumber
                      ? 'bg-ink text-white'
                      : 'bg-line text-ink'
                }`}
              >
                {isDone ? <Check className="size-4" strokeWidth={3} /> : number}
              </span>
              <span className="line-clamp-2 pr-2 text-sm font-semibold break-words group-last:pr-0 first-letter:uppercase">
                {label}
              </span>
              {isDone && <span className="sr-only">Done</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
