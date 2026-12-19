import {
  LngLatBounds,
  Map,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { LocateFixed, Navigation } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDuration } from '../../utils/format';
import { followCar } from './follow-car';
import {
  coveredPx,
  DEFAULT_CENTER,
  DELAY_CLASS,
  FIT_PADDING_PX,
  GLIDE_MS,
  isFar,
  ME_CLASS,
  ME_ZOOM,
  PIN_CLASS,
  PIN_NAME_CLASS,
  pinDotClass,
  ROUTE_LABEL_CLASS,
  type MapContent,
  type MapPoint,
} from './map-config';
import { addLayers, drawAccuracy, drawOthers, drawRoute, TOUCH_LAYER } from './map-layers';
import { circleAround, findLabelSpot } from './map-motion';
import { quietStyle, styleUrl } from './map-style';
import { MapLoadError } from './MapMessage';

setWorkerUrl(workerUrl);

function createLabel(className: string, text: string) {
  const label = document.createElement('div');
  label.className = className;
  // Never as HTML: the names of places come from outside.
  label.textContent = text;
  return label;
}

function createPin({ kind, number, title }: MapPoint) {
  const pin = createLabel(PIN_CLASS, '');
  pin.append(
    createLabel(pinDotClass(kind), String(number ?? '')),
    createLabel(PIN_NAME_CLASS, title),
  );
  pin.title = title;
  pin.dataset.pin = '';
  return pin;
}

/** The delay is known for the whole route only, so it is shown where one slow part explains it. */
function findDelay({ path, traffic }: NonNullable<MapContent['route']>) {
  if (!traffic || traffic.delayS < 60 || traffic.slowParts.length !== 1) return undefined;
  const { from, to } = traffic.slowParts[0]!;
  const location = path[Math.floor((from + to) / 2)];
  return location && { location, text: `+${formatDuration(traffic.delayS)} delay` };
}

/** Hides labels that would cover a pin, its name, or a label before them in the list. */
function hideOverlaps(map: Map, labels: HTMLElement[]) {
  const pins = [...map.getContainer().querySelectorAll('[data-pin], [data-pin] > *')];
  const taken = pins.map((pin) => pin.getBoundingClientRect());
  for (const label of labels) {
    const box = label.getBoundingClientRect();
    const isCovering = taken.some(
      (other) =>
        box.left < other.right &&
        box.right > other.left &&
        box.top < other.bottom &&
        box.bottom > other.top,
    );
    label.style.visibility = isCovering ? 'hidden' : '';
    if (!isCovering) taken.push(box);
  }
}

const MAP_BUTTON =
  'absolute right-3 bottom-[calc(var(--map-height)-var(--map)+var(--radius-sheet)+2.25rem)] z-10 flex h-12 items-center gap-2 rounded-full bg-panel font-semibold shadow-float transition-colors hover:bg-soft lg:right-4 lg:bottom-10 [&_svg]:size-5';

type TomTomMapProps = MapContent & {
  apiKey: string;
  /** On a phone: whether the sheet leaves most of the map free. */
  isLarge: boolean;
};

/** TomTom's map style, drawn with the open-source MapLibre library. */
export default function TomTomMap(props: TomTomMapProps) {
  const { apiKey, isLarge, points, me, route, otherRoutes, onSelectRoute, car } = props;
  const isDriving = car !== undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  /** Set once the style has loaded, because lines cannot be drawn before that. */
  const [map, setMap] = useState<Map>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let instance: Map;
    try {
      instance = new Map({
        container: containerRef.current!,
        center: DEFAULT_CENTER,
        zoom: 11,
        attributionControl: { compact: false, customAttribution: '© TomTom' },
      });
    } catch {
      // Thrown when the browser has no WebGL support.
      setFailed(true);
      return;
    }
    instance.addControl(new NavigationControl({ showCompass: false }));

    // A single missing tile is harmless, but without its style the map stays blank.
    let hasStyle = false;
    instance.on('style.load', () => {
      hasStyle = true;
      addLayers(instance);
      setMap(instance);
    });
    instance.on('error', () => {
      if (!hasStyle) setFailed(true);
    });

    instance.setStyle(styleUrl(apiKey), { transformStyle: (_, style) => quietStyle(style) });

    return () => {
      setMap(undefined);
      instance.remove();
    };
  }, [apiKey]);

  /** Glides to these places, in the part of the map that can be seen. */
  const showPlaces = useCallback(
    (places: { lat: number; lng: number }[], maxZoom: number) => {
      if (!map || !places.length) return;
      const bounds = new LngLatBounds();
      places.forEach((place) => bounds.extend(place));
      const padding = coveredPx(map, isLarge);
      const before = map.getPadding();
      // The map can only work out a view for the padding that it has.
      map.setPadding(padding);
      const view = map.cameraForBounds(bounds, {
        padding: places.length > 1 ? FIT_PADDING_PX : 0,
        maxZoom,
        bearing: 0,
        pitch: 0,
      });
      map.setPadding(before);
      map.easeTo({
        ...view,
        padding,
        pitch: 0,
        duration: isFar(map, bounds.getCenter()) ? 0 : GLIDE_MS,
        easing: (share) => 1 - (1 - share) ** 3,
      });
    },
    [map, isLarge],
  );

  const showMe = useCallback(() => {
    if (me) showPlaces([me.location, ...circleAround(me.location, me.accuracyM ?? 0)], ME_ZOOM);
  }, [me, showPlaces]);

  useEffect(() => {
    if (!map) return;
    const markers = points.map((point) =>
      new Marker({ element: createPin(point) }).setLngLat(point.location).addTo(map),
    );
    return () => markers.forEach((marker) => marker.remove());
  }, [map, points]);

  useEffect(() => {
    if (!map) return;
    drawAccuracy(map, me);
    if (!me) return;
    const element = createLabel('', '');
    element.append(createLabel(ME_CLASS, ''));
    element.title = 'Your location';
    element.dataset.pin = '';
    const marker = new Marker({ element }).setLngLat(me.location).addTo(map);
    return () => void marker.remove();
  }, [map, me]);

  useEffect(() => {
    // While driving, the view belongs to the driver.
    if (!map || isDriving) return;
    const showAll = () => {
      const paths = [route, ...(otherRoutes ?? [])].flatMap((shown) => shown?.path ?? []);
      const places = [...points.map((point) => point.location), ...paths];
      if (places.length) showPlaces(places, ME_ZOOM);
      else showMe();
    };
    showAll();
    map.on('resize', showAll);
    return () => void map.off('resize', showAll);
  }, [map, points, route, otherRoutes, isDriving, showPlaces, showMe]);

  const [isFollowing, setIsFollowing] = useState(true);
  const followerRef = useRef<ReturnType<typeof followCar>>(undefined);
  const isLargeRef = useRef(isLarge);
  useEffect(() => void (isLargeRef.current = isLarge), [isLarge]);
  useEffect(() => {
    if (!map || !isDriving) return;
    const follower = followCar(map, () => coveredPx(map, isLargeRef.current), setIsFollowing);
    followerRef.current = follower;
    return () => {
      follower.stop();
      followerRef.current = undefined;
    };
  }, [map, isDriving]);
  useEffect(() => {
    if (car) followerRef.current?.update(car);
  }, [map, car]);
  useEffect(() => {
    followerRef.current?.recenter();
  }, [isLarge]);

  useEffect(() => {
    if (!map) return;
    drawRoute(map, route, isDriving);
    const delay = route && findDelay(route);
    if (!delay) return;
    const marker = new Marker({
      element: createLabel(DELAY_CLASS, delay.text),
      anchor: 'right',
      offset: [-12, 0],
    })
      .setLngLat(delay.location)
      .addTo(map);
    return () => void marker.remove();
  }, [map, route, isDriving]);

  useEffect(() => {
    if (!map) return;
    drawOthers(map, otherRoutes);
    if (!route || !otherRoutes?.length) return;

    const all = [{ ...route, id: undefined }, ...otherRoutes];
    const pins = points.map((point) => point.location);
    const labels = all.map(({ id, path, durationS }) => {
      const isSelected = id === undefined;
      const color = isSelected ? 'bg-accent-strong text-white' : 'bg-white text-ink cursor-pointer';
      const element = createLabel(`${ROUTE_LABEL_CLASS} ${color}`, formatDuration(durationS ?? 0));
      if (!isSelected) element.addEventListener('click', () => onSelectRoute?.(id));
      const others = all.filter((other) => other.id !== id).map((other) => other.path);
      return new Marker({ element }).setLngLat(findLabelSpot(path, others, pins)).addTo(map);
    });

    const tidy = () =>
      hideOverlaps(
        map,
        labels.map((label) => label.getElement()),
      );
    tidy();
    map.on('move', tidy);

    const select = ({ features }: MapLayerMouseEvent) =>
      onSelectRoute?.(Number(features![0]!.properties.id));
    const point = () => (map.getCanvas().style.cursor = 'pointer');
    const unpoint = () => (map.getCanvas().style.cursor = '');
    map.on('click', TOUCH_LAYER, select);
    map.on('mouseenter', TOUCH_LAYER, point);
    map.on('mouseleave', TOUCH_LAYER, unpoint);
    return () => {
      map.off('move', tidy);
      labels.forEach((label) => label.remove());
      map.off('click', TOUCH_LAYER, select);
      map.off('mouseenter', TOUCH_LAYER, point);
      map.off('mouseleave', TOUCH_LAYER, unpoint);
      unpoint();
    };
  }, [map, points, route, otherRoutes, onSelectRoute]);

  if (failed) return <MapLoadError />;
  return (
    <>
      <div ref={containerRef} className="map-canvas h-full" />
      {map && isDriving && !isFollowing && (
        <button
          type="button"
          className={`${MAP_BUTTON} px-5 text-accent-text`}
          onClick={() => followerRef.current?.recenter()}
        >
          <Navigation aria-hidden="true" className="fill-current" />
          Re-centre
        </button>
      )}
      {map && !isDriving && me && (
        <button
          type="button"
          aria-label="Show my location"
          className={`${MAP_BUTTON} w-12 justify-center`}
          onClick={showMe}
        >
          <LocateFixed aria-hidden="true" />
        </button>
      )}
    </>
  );
}
