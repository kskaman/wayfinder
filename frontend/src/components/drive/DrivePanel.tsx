import { CircleCheck, Clock, Flag, MapPin, Route, Timer, TriangleAlert } from 'lucide-react';
import type { DriveState } from '../../driving/drive-session';
import { estimate } from '../../driving/route-progress';
import { describeTraffic } from '../../utils/plan-text';
import { formatDistance, formatDuration, formatTime } from '../../utils/format';
import { Chip } from '../ui/Chip';
import { Eyebrow } from '../ui/Eyebrow';
import { Stats } from '../ui/Stats';

type DrivePanelProps = { state: DriveState; arriveBy: string | null };

const TITLE = 'text-3xl font-semibold tracking-tight text-balance first-letter:uppercase';

/** The few facts a driver needs, large enough to read at a glance. */
export function DrivePanel({ state, arriveBy }: DrivePanelProps) {
  const { route, fix, time, progress } = state;
  if (!route || !fix) {
    return <p className={TITLE}>{fix ? 'Finding your route…' : 'Finding your position…'}</p>;
  }
  const { phase, legIndex } = progress;
  const { label } = route.stops[legIndex]!;
  const { toStopM, stopAt, arriveAt } = estimate(route, progress, time);
  const isLast = legIndex === route.stops.length - 1;

  return (
    <div className="space-y-2">
      {phase === 'driving' && <Eyebrow icon={MapPin}>Next stop</Eyebrow>}
      {phase === 'at_stop' && <Eyebrow icon={MapPin}>You are at</Eyebrow>}
      <p className={TITLE}>{phase === 'arrived' ? 'You have arrived' : label}</p>
      {arriveBy && <Deadline arriveAt={arriveAt} arriveBy={arriveBy} />}

      {phase === 'driving' && (
        <div className="pt-3">
          <Stats
            items={[
              { icon: Clock, label: 'Arrival', value: formatTime(stopAt) },
              { icon: Timer, label: 'Time', value: formatDuration((stopAt - time) / 1000) },
              { icon: Route, label: 'Distance', value: formatDistance(toStopM) },
            ]}
          />
        </div>
      )}
      {(phase !== 'driving' || !isLast) && (
        <p className="flex items-center gap-2 pt-2 font-medium tabular-nums">
          <Flag aria-hidden="true" className="size-4 text-muted" />
          {phase === 'arrived' ? 'Arrived' : 'Final arrival'} {formatTime(arriveAt)}
        </p>
      )}
      {phase !== 'arrived' && (
        <p className="text-sm text-muted">{describeTraffic(route.traffic)}</p>
      )}
    </div>
  );
}

function Deadline({ arriveAt, arriveBy }: { arriveAt: number; arriveBy: string }) {
  const lateByS = (arriveAt - Date.parse(arriveBy)) / 1000;
  const deadline = formatTime(arriveBy);
  return lateByS > 0 ? (
    <Chip tone="danger" icon={TriangleAlert}>
      {`${formatDuration(lateByS)} late for ${deadline}`}
    </Chip>
  ) : (
    <Chip tone="good" icon={CircleCheck}>{`In time for ${deadline}`}</Chip>
  );
}
