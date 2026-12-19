import type { ReactNode } from 'react';
import type { MapContent } from '../map/map-config';
import { useShowOnMap } from '../map/MapStage';
import { SheetHandle } from './SheetHandle';

type MapLayoutProps = {
  /** Without it, the map keeps showing what it shows now. */
  map?: MapContent;
  children: ReactNode;
};

/**
 * The details over the map: a sheet that scrolls up over it on a phone, and a floating panel on
 * a wide screen.
 */
export function MapLayout({ map, children }: MapLayoutProps) {
  useShowOnMap(map);
  return (
    <main className="relative z-10 mt-[calc(var(--map)-var(--radius-sheet))] min-h-[calc(100svh-var(--map)+var(--radius-sheet))] rounded-t-sheet bg-panel px-5 pb-6 shadow-float transition-[margin-top] duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-dragging:transition-none motion-reduce:transition-none lg:absolute lg:top-20 lg:left-4 lg:mt-0 lg:max-h-[calc(100dvh-6rem)] lg:min-h-0 lg:w-105 lg:overflow-y-auto lg:rounded-sheet lg:p-6">
      <SheetHandle />
      <div className="space-y-6">{children}</div>
    </main>
  );
}
