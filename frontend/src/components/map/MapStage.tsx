import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MapContent } from './map-config';
import { MapView } from './MapView';

type Stage = {
  show: (content: MapContent | null) => void;
  isLarge: boolean;
  setIsLarge: (isLarge: boolean) => void;
};

const StageContext = createContext<Stage>({
  show: () => {},
  isLarge: false,
  setIsLarge: () => {},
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

  const show = useCallback((next: MapContent | null) => {
    setContent(next);
    if (next) setIsNeeded(true);
  }, []);
  const stage = useMemo(() => ({ show, isLarge, setIsLarge }), [show, isLarge]);

  return (
    <StageContext value={stage}>
      <div className={isLarge ? '[--map:82svh]' : '[--map:44svh]'}>
        {children}
        <div
          className={`fixed inset-x-0 top-0 h-(--map) bg-land lg:h-dvh ${content ? '' : 'invisible'}`}
        >
          {isNeeded && <MapView {...(content ?? EMPTY)} />}
        </div>
      </div>
    </StageContext>
  );
}

const EMPTY: MapContent = { points: [] };

export const useMapSize = () => {
  const { isLarge, setIsLarge } = useContext(StageContext);
  return [isLarge, setIsLarge] as const;
};

/** Draws this on the map. `null` hides the map, and `undefined` leaves it as it is. */
export function useShowOnMap(content: MapContent | null | undefined) {
  const { show } = useContext(StageContext);
  useEffect(() => {
    if (content !== undefined) show(content);
  }, [show, content]);
}
