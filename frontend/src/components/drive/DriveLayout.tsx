import type { Coordinates } from '@wayfinder/shared';
import { useMemo, type ReactNode } from 'react';
import type { DriveStop } from '../../driving/route-progress';
import { MapLayout } from '../layout/MapLayout';
import type { MapContent, MapPoint } from '../map/map-config';

type DriveLayoutProps = {
  stops: DriveStop[];
  route?: MapContent['route'];
  vehicle?: Coordinates;
  driven?: Coordinates[];
  children: ReactNode;
};

export function DriveLayout({ stops, children, ...map }: DriveLayoutProps) {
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
  return <MapLayout map={{ points, ...map }}>{children}</MapLayout>;
}
