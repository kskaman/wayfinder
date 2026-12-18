import type { Coordinates } from '@wayfinder/shared';
import { useMemo, type ReactNode } from 'react';
import type { DriveStop } from '../../driving/route-progress';
import type { MapContent, MapPoint } from '../map/map-config';
import { MapView } from '../map/MapView';

type DriveLayoutProps = {
  stops: DriveStop[];
  route?: MapContent['route'];
  vehicle?: Coordinates;
  children: ReactNode;
};

export function DriveLayout({ stops, route, vehicle, children }: DriveLayoutProps) {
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
  return (
    <main className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
      <div className="space-y-6 bg-panel p-4 sm:p-6 lg:w-105 lg:shrink-0 lg:overflow-y-auto">
        {children}
      </div>
      <div className="order-first h-80 lg:order-last lg:h-auto lg:flex-1">
        <MapView points={points} route={route} vehicle={vehicle} />
      </div>
    </main>
  );
}
