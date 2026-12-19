import { useRef, type PointerEvent } from 'react';
import { MAP_SHARE } from '../map/map-config';
import { useMapStage } from '../map/MapStage';

/** Less than this is a shaky tap, not a drag. */
const DRAG_PX = 6;

/** Drag it, or press it, to see more or less of the map on a phone. */
export function SheetHandle() {
  const { isLarge, setIsLarge, setDraggedPx } = useMapStage();
  const drag = useRef<{ fromY: number; heightPx: number; hasMoved: boolean }>(undefined);

  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const sheet = event.currentTarget.parentElement!;
    const radiusPx = Number.parseFloat(getComputedStyle(sheet).borderTopLeftRadius);
    drag.current = {
      fromY: event.clientY,
      heightPx: sheet.getBoundingClientRect().top + radiusPx,
      hasMoved: false,
    };
  };
  const heightAt = (y: number) => {
    const { fromY, heightPx } = drag.current!;
    const px = (heightPx + y - fromY) / window.innerHeight;
    const [min, max] = [MAP_SHARE.small / 100, MAP_SHARE.large / 100];
    return Math.min(max, Math.max(min, px)) * window.innerHeight;
  };
  const move = ({ clientY }: PointerEvent) => {
    const { current } = drag;
    if (!current) return;
    if (!current.hasMoved && Math.abs(clientY - current.fromY) < DRAG_PX) return;
    current.hasMoved = true;
    window.scrollTo({ top: 0 });
    setDraggedPx(heightAt(clientY));
  };
  const end = ({ clientY }: PointerEvent) => {
    const { current } = drag;
    if (current?.hasMoved) {
      // A short pull is enough: it goes on in the direction of the finger.
      if (Math.abs(clientY - current.fromY) > 40) setIsLarge(clientY > current.fromY);
      setDraggedPx(undefined);
    }
  };

  return (
    <button
      type="button"
      aria-label={isLarge ? 'Show a smaller map' : 'Show a larger map'}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={() => {
        // The browser also reports a click at the end of a drag.
        if (!drag.current?.hasMoved) {
          setIsLarge(!isLarge);
          window.scrollTo({ top: 0 });
        }
        drag.current = undefined;
      }}
      className="mb-1 grid h-8 w-full touch-none place-content-center lg:hidden"
    >
      <span className="h-1 w-10 rounded-full bg-ink/30" />
    </button>
  );
}
