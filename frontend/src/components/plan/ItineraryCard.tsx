import type { PlanOption } from '@wayfinder/shared';
import { Car, CircleCheck, Route, Timer, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatDistance, formatDuration, formatTime } from '../../utils/format';
import { describeTraffic, listBroken, listUnconfirmed } from '../../utils/plan-text';
import { Chip } from '../ui/Chip';
import { Notice } from '../ui/Notice';
import { Stats } from '../ui/Stats';

type ItineraryCardProps = {
  option: PlanOption;
  departAt: string;
  cannotVerify: string[];
  showBroken: boolean;
};

/** Each step draws the line down to the next one. */
const STEP =
  'relative flex gap-3 pb-5 before:absolute before:inset-y-0 before:left-3.25 before:w-0.5 before:bg-accent last:pb-0 last:before:hidden';

const seconds = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 1000;

export function ItineraryCard(props: ItineraryCardProps) {
  const { option, departAt, cannotVerify, showBroken } = props;
  const { itinerary, route } = option;
  const { stops, drivingS, distanceM } = itinerary;
  const arriveAt = stops.at(-1)!.arriveAt;
  const deadline = itinerary.checks.find((check) => check.constraint === 'arrive_by');
  const broken = showBroken ? listBroken(itinerary) : [];
  const unconfirmed = [...listUnconfirmed(itinerary), ...cannotVerify];

  return (
    <section aria-label="Your trip" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          Arrive {formatTime(arriveAt)}
        </p>
        {deadline?.status === 'met' && (
          <Chip tone="good" icon={CircleCheck}>
            On time
          </Chip>
        )}
        {deadline?.status === 'not_met' && (
          <Chip tone="danger" icon={TriangleAlert}>
            {`${formatDuration(deadline.overByS ?? 0)} late`}
          </Chip>
        )}
      </div>
      <div className="space-y-2">
        <Stats
          items={[
            {
              icon: Timer,
              label: 'Total',
              value: formatDuration(seconds(departAt, arriveAt)),
            },
            { icon: Car, label: 'Driving', value: formatDuration(drivingS) },
            { icon: Route, label: 'Distance', value: formatDistance(distanceM) },
          ]}
        />
        <p className="text-sm text-muted">{describeTraffic(route.traffic)}</p>
      </div>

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

      <ol>
        <li className={STEP}>
          <Marker className="bg-accent">
            <span className="size-2.5 rounded-full bg-white" />
          </Marker>
          <p className="flex-1 pt-0.5 font-semibold">Start</p>
          <p className="tabular-nums">{formatTime(departAt)}</p>
        </li>
        {stops.map(({ label, place, arriveAt, leaveAt, visitAssumed }, i) => {
          const stayS = seconds(arriveAt, leaveAt);
          return (
            <li key={label + place.placeId} className={STEP}>
              <Marker className={i === stops.length - 1 ? 'bg-accent-strong' : 'bg-ink'}>
                {i + 1}
              </Marker>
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
    </section>
  );
}

const Marker = ({ className, children }: { className: string; children: ReactNode }) => (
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
