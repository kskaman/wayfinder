import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { MAP_SHARE, type MapContent } from './map-config';
import { MapView } from './MapView';

type Stage = {
  show: (content: MapContent | null) => void;
  isLarge: boolean;
  setIsLarge: (isLarge: boolean) => void;
  /** How much of the map a finger on the sheet's handle leaves free just now. */
  setDraggedPx: (heightPx: number | undefined) => void;
};

const StageContext = createContext<Stage>({
  show: () => {},
  isLarge: false,
  setIsLarge: () => {},
  setDraggedPx: () => {},
});

/**
 * Holds the only map of the app, behind all pages. Pages choose what it shows, so moving between
 * them never loads the map again.
 */
export function MapStage({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<MapContent | null>(null);
  /** The map is not loaded before a page needs it. After that it stays, even while hidden. */
  const [isNeeded, setIsNeeded] = useState(false);
  const [isLarge, setIsLarge] = useState(false);
  const [draggedPx, setDraggedPx] = useState<number>();

  const show = useCallback((next: MapContent | null) => {
    setContent(next);
    if (next) setIsNeeded(true);
  }, []);
  const stage = useMemo(() => ({ show, isLarge, setIsLarge, setDraggedPx }), [show, isLarge]);
  const share = isLarge ? MAP_SHARE.large : MAP_SHARE.small;
  const sizes = {
    '--map-height': `${MAP_SHARE.large}svh`,
    '--map': draggedPx === undefined ? `${share}svh` : `${draggedPx}px`,
  } as CSSProperties;

  return (
    <StageContext value={stage}>
      <div style={sizes} data-dragging={draggedPx === undefined ? undefined : ''} className="group">
        {children}
        <div
          className={`fixed inset-x-0 top-0 h-(--map-height) bg-land lg:h-dvh ${content ? '' : 'invisible'}`}
        >
          {isNeeded && <MapView {...(content ?? EMPTY)} isLarge={isLarge} />}
        </div>
      </div>
    </StageContext>
  );
}

const EMPTY: MapContent = { points: [] };

export const useMapStage = () => useContext(StageContext);

/** Draws this on the map. `null` hides the map, and `undefined` leaves it as it is. */
export function useShowOnMap(content: MapContent | null | undefined) {
  const { show } = useMapStage();
  useEffect(() => {
    if (content !== undefined) show(content);
  }, [show, content]);
}
