import { useMemo, type ReactNode } from 'react';
import type { DriveStop } from '../../driving/route-progress';
import { MapLayout } from '../layout/MapLayout';
import type { Start } from '../location/StartPoint';
import type { Car, MapContent, MapPoint } from '../map/map-config';

type DriveLayoutProps = {
  stops: DriveStop[];
  route?: MapContent['route'];
  /** Where the drive would begin. */
  start?: Start;
  car?: Car;
  children: ReactNode;
};

export function DriveLayout({ stops, route, start, car, children }: DriveLayoutProps) {
  const points = useMemo(
    () =>
      stops.map(({ number, label, location }, i): MapPoint => ({
        id: String(number),
        kind: i === stops.length - 1 ? 'destination' : 'stop',
        number,
        title: label,
        location,
      })),
    [stops],
  );
  const map = useMemo(
    () => ({ points, route, car, me: start && !start.place ? start : undefined }),
    [points, route, start, car],
  );
  return <MapLayout map={map}>{children}</MapLayout>;
}
