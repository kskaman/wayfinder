import type { TurnDirection } from '@wayfinder/shared';
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  RefreshCcw,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { nextTurn, type DriveRoute, type Progress } from '../../driving/route-progress';
import { formatDistance } from '../../utils/format';

/** From here on the turn is close: the heads-up stands out, and the phone vibrates once. */
export const ALERT_M = 500;
/** Closer than this, "In 10 m" would already be late. */
const NOW_M = 20;

const ICONS: Record<TurnDirection, LucideIcon> = {
  left: CornerUpLeft,
  right: CornerUpRight,
  slight_left: ArrowUpLeft,
  slight_right: ArrowUpRight,
  sharp_left: CornerUpLeft,
  sharp_right: CornerUpRight,
  u_turn: Undo2,
  straight: ArrowUp,
  roundabout: RefreshCcw,
};

type TurnHeadsUpProps = { route: DriveRoute; progress: Progress };

/** The next turn before the next stop, with how far away it is. */
export function TurnHeadsUp({ route, progress }: TurnHeadsUpProps) {
  const turn = nextTurn(route, progress);
  const isNear = turn !== undefined && turn.inM <= ALERT_M;
  const alertFor = isNear ? turn.alongM : undefined;

  // Once per turn, not on every new position.
  const alerted = useRef<number>(undefined);
  useEffect(() => {
    if (alertFor === undefined || alerted.current === alertFor) return;
    alerted.current = alertFor;
    if ('vibrate' in navigator) navigator.vibrate(200);
  }, [alertFor]);

  if (!turn) return null;
  const Icon = ICONS[turn.direction];
  return (
    <div
      className={`flex items-center gap-4 rounded-2xl px-4 py-3 ${
        isNear ? 'bg-accent-strong text-white' : 'bg-soft text-ink'
      }`}
    >
      <Icon aria-hidden="true" className="size-10 shrink-0" strokeWidth={2.5} />
      <div className="min-w-0">
        <p className="text-2xl font-semibold tabular-nums">
          {turn.inM < NOW_M ? 'Now' : `In ${formatDistance(turn.inM)}`}
        </p>
        <p className="font-medium text-pretty">{turn.text}</p>
      </div>
      {/* The distance changes every second, so only the alert itself is announced. */}
      <p className="sr-only" role="status">
        {isNear ? `Coming up: ${turn.text}` : ''}
      </p>
    </div>
  );
}
