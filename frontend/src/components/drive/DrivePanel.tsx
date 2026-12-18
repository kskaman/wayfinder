import type { DriveState } from '../../driving/drive-session';
import { estimate } from '../../driving/route-progress';
import { describeTraffic } from '../../utils/plan-text';
import { formatDistance, formatDuration, formatTime } from '../../utils/format';

type DrivePanelProps = { state: DriveState; arriveBy: string | null };

/** The few facts a driver needs, large enough to read at a glance. */
export function DrivePanel({ state, arriveBy }: DrivePanelProps) {
  const { route, fix, progress } = state;
  if (!route || !fix) {
    return (
      <div className="rounded-lg bg-sign px-4 py-3 text-white">
        <p className="text-2xl font-bold">
          {fix ? 'Finding your route…' : 'Finding your position…'}
        </p>
      </div>
    );
  }
  const { label } = route.stops[progress.legIndex]!;
  const { toStopM, stopAt, arriveAt } = estimate(route, progress, fix.at);
  const isLast = progress.legIndex === route.stops.length - 1;

  return (
    <div className="rounded-lg bg-sign px-4 py-3 text-white">
      {progress.phase === 'arrived' ? (
        <p className="text-3xl font-bold">You have arrived</p>
      ) : progress.phase === 'at_stop' ? (
        <>
          <p>You are at</p>
          <p className="text-3xl font-bold first-letter:uppercase">{label}</p>
        </>
      ) : (
        <>
          <p>Next stop</p>
          <p className="text-3xl font-bold first-letter:uppercase">{label}</p>
          <p className="mt-1 text-lg tabular-nums">
            {formatDistance(toStopM)}
            {!isLast && `, there at ${formatTime(stopAt)}`}
          </p>
        </>
      )}
      <p className="mt-2 border-t border-white/30 pt-2 text-lg font-semibold tabular-nums">
        {progress.phase === 'arrived' ? 'Arrived' : 'Final arrival'} {formatTime(arriveAt)}
      </p>
      {arriveBy && <p>{describeDeadline(arriveAt, arriveBy)}</p>}
      {progress.phase !== 'arrived' && (
        <p className="text-sm opacity-85">{describeTraffic(route.traffic)}</p>
      )}
    </div>
  );
}

function describeDeadline(arriveAt: number, arriveBy: string) {
  const lateByS = (arriveAt - Date.parse(arriveBy)) / 1000;
  const deadline = formatTime(arriveBy);
  return lateByS > 0
    ? `${formatDuration(lateByS)} late for ${deadline}`
    : `In time for ${deadline}`;
}
