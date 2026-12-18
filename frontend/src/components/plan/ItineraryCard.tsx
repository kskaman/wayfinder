import type { PlanOption } from '@wayfinder/shared';
import { formatDistance, formatDuration, formatTime } from '../../utils/format';
import { listBroken, listUnconfirmed } from '../../utils/plan-text';
import { Notice } from '../ui/Notice';

type ItineraryCardProps = {
  option: PlanOption;
  departAt: string;
  cannotVerify: string[];
  showBroken: boolean;
};

/** Each step draws the line down to the next one. */
const STEP =
  'relative flex gap-3 pb-4 before:absolute before:inset-y-0 before:left-3.25 before:w-0.5 before:bg-line last:pb-0 last:before:hidden';

const seconds = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 1000;

export function ItineraryCard(props: ItineraryCardProps) {
  const { option, departAt, cannotVerify, showBroken } = props;
  const { itinerary, route } = option;
  const { stops, drivingS, distanceM } = itinerary;
  const arriveAt = stops.at(-1)!.arriveAt;
  const broken = showBroken ? listBroken(itinerary) : [];
  const unconfirmed = [...listUnconfirmed(itinerary), ...cannotVerify];

  return (
    <section aria-label="Your trip" className="space-y-4">
      <div className="rounded-lg bg-sign px-4 py-3 text-white">
        <p className="text-3xl font-bold tabular-nums">Arrive {formatTime(arriveAt)}</p>
        <p className="mt-1">
          {formatDuration(seconds(departAt, arriveAt))} in total, {formatDuration(drivingS)} driving,{' '}
          {formatDistance(distanceM)}
        </p>
        <p className="text-sm opacity-85">
          {route.trafficIncluded ? 'With current traffic' : 'Without traffic'}
        </p>
      </div>

      <ol>
        <li className={STEP}>
          <Marker className="bg-ink" />
          <p className="flex-1 font-semibold">Start</p>
          <p className="tabular-nums">{formatTime(departAt)}</p>
        </li>
        {stops.map(({ label, place, arriveAt, leaveAt, visitAssumed }, i) => {
          const stayS = seconds(arriveAt, leaveAt);
          return (
            <li key={label + place.placeId} className={STEP}>
              <Marker className="bg-sign">{i + 1}</Marker>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{place.name}</p>
                <p className="text-sm text-muted">{place.address}</p>
                {stayS > 0 && (
                  <p className="text-sm text-muted">
                    {formatDuration(stayS)} for {label}
                    {visitAssumed && ' (our estimate)'}
                  </p>
                )}
              </div>
              <p className="tabular-nums">{formatTime(arriveAt)}</p>
            </li>
          );
        })}
      </ol>

      {broken.length > 0 && (
        <Notice tone="danger">
          <List title="This trip does not give you everything" items={broken} />
        </Notice>
      )}
      {unconfirmed.length > 0 && (
        <Notice>
          <List title="Not confirmed, please check" items={unconfirmed} />
        </Notice>
      )}
    </section>
  );
}

const Marker = ({ className, children }: { className: string; children?: number }) => (
  <span
    aria-hidden="true"
    className={`relative grid size-7 shrink-0 place-content-center rounded-full text-sm font-bold text-white ring-4 ring-panel ${className}`}
  >
    {children}
  </span>
);

const List = ({ title, items }: { title: string; items: string[] }) => (
  <>
    <p className="font-semibold">{title}</p>
    <ul className="list-disc pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  </>
);
