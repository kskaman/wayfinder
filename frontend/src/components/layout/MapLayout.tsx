import { useState, type ReactNode } from 'react';
import type { MapContent } from '../map/map-config';
import { MapView } from '../map/MapView';

type MapLayoutProps = { map: MapContent; children: ReactNode };

/**
 * A map with the details over it: a sheet that scrolls up over the map on a phone, and a
 * floating panel on a wide screen.
 */
export function MapLayout({ map, children }: MapLayoutProps) {
  const [isMapLarge, setIsMapLarge] = useState(false);
  return (
    <main className={isMapLarge ? '[--map:82svh]' : '[--map:44svh]'}>
      <div className="relative z-10 mt-[calc(var(--map)-var(--radius-sheet))] min-h-[calc(100svh-var(--map)+var(--radius-sheet))] rounded-t-sheet bg-panel px-5 pb-6 shadow-float lg:absolute lg:top-20 lg:left-4 lg:mt-0 lg:max-h-[calc(100dvh-6rem)] lg:min-h-0 lg:w-105 lg:overflow-y-auto lg:rounded-sheet lg:p-6">
        <button
          type="button"
          aria-label={isMapLarge ? 'Show a smaller map' : 'Show a larger map'}
          onClick={() => {
            setIsMapLarge(!isMapLarge);
            window.scrollTo({ top: 0 });
          }}
          className="mx-auto mb-1 grid h-8 w-24 place-content-center lg:hidden"
        >
          <span className="h-1 w-10 rounded-full bg-ink/30" />
        </button>
        <div className="space-y-6">{children}</div>
      </div>
      <div className="fixed inset-x-0 top-0 h-(--map) bg-land lg:h-dvh">
        <MapView {...map} />
      </div>
    </main>
  );
}
