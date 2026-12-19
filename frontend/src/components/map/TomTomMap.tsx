import type { Coordinates } from '@wayfinder/shared';
import {
  LngLat,
  LngLatBounds,
  Map,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type LineLayerSpecification,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '../../utils/format';
import {
  coveredPx,
  DEFAULT_CENTER,
  DELAY_CLASS,
  FIT_PADDING_PX,
  FOLLOW_PAUSE_MS,
  FOLLOW_ZOOM,
  GLIDE_MS,
  MIN_HEADING_M,
  PIN_CLASS,
  PIN_NAME_CLASS,
  pinDotClass,
  ROUTE_COLORS,
  VEHICLE_CLASS,
  VEHICLE_ICON,
  type MapContent,
  type MapPoint,
} from './map-config';
import { quietStyle, styleUrl } from './map-style';
import { MapLoadError } from './MapMessage';

setWorkerUrl(workerUrl);

const ROUTE_ID = 'route';
const DRIVEN_ID = 'driven';
const OTHERS_ID = 'other-routes';
const OTHER_LAYERS = ['other-edge', 'other-line', 'other-touch'];
const ROUTE_LAYERS = ['route-edge', 'route-line', 'route-slow'];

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
  return pin;
}

const toLine = (part: Coordinates[], isSlow = false) => ({
  type: 'Feature' as const,
  properties: { isSlow },
  geometry: { type: 'LineString' as const, coordinates: part.map(({ lat, lng }) => [lng, lat]) },
});

/** The whole route, then its slow parts, which are drawn on top. */
const toLines = ({ path, traffic }: NonNullable<MapContent['route']>) => [
  toLine(path),
  ...(traffic?.slowParts ?? []).map(({ from, to }) => toLine(path.slice(from, to + 1), true)),
];

/** The delay is known for the whole route only, so it is shown where one slow part explains it. */
function findDelay({ path, traffic }: NonNullable<MapContent['route']>) {
  if (!traffic || traffic.delayS < 60 || traffic.slowParts.length !== 1) return undefined;
  const { from, to } = traffic.slowParts[0]!;
  const location = path[Math.floor((from + to) / 2)];
  return location && { location, text: `+${formatDuration(traffic.delayS)} delay` };
}

/** Degrees clockwise from north. */
function headingOf(from: Coordinates, to: Coordinates) {
  const east = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  return (Math.atan2(east, to.lat - from.lat) * 180) / Math.PI;
}

/** TomTom's map style, drawn with the open-source MapLibre library. */
export default function TomTomMap(props: MapContent & { apiKey: string }) {
  const { apiKey, points, route, otherRoutes, onSelectRoute, vehicle, driven } = props;
  const isFollowing = vehicle !== undefined;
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
    // Centers everything in the part of the map that can be seen.
    const keepClear = () => void instance.setPadding(coveredPx());
    keepClear();
    instance.on('resize', keepClear);

    // A single missing tile is harmless, but without its style the map stays blank.
    let hasStyle = false;
    instance.on('style.load', () => {
      hasStyle = true;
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

  useEffect(() => {
    const [first] = points;
    if (!map || !first) return;

    const markers = points.map((point) =>
      new Marker({ element: createPin(point) }).setLngLat(point.location).addTo(map),
    );

    const showAll = () => {
      // While driving, the view belongs to the driver.
      if (isFollowing) return;
      if (points.length === 1 && !route) {
        return void map.jumpTo({ center: first.location, zoom: 13 });
      }
      const bounds = new LngLatBounds();
      const paths = [route, ...(otherRoutes ?? [])].flatMap((shown) => shown?.path ?? []);
      for (const location of [...points.map((point) => point.location), ...paths]) {
        bounds.extend(location);
      }
      // In a straight line. The default zooms out and in again, which loads tiles on the way.
      map.fitBounds(bounds, { padding: FIT_PADDING_PX, linear: true, duration: GLIDE_MS });
    };
    showAll();
    map.on('resize', showAll);
    return () => {
      map.off('resize', showAll);
      markers.forEach((marker) => marker.remove());
    };
  }, [map, points, route, otherRoutes, isFollowing]);

  const vehicleRef = useRef<{ marker: Marker; pausedUntil: number; headingFrom?: Coordinates }>(
    undefined,
  );
  useEffect(() => {
    if (!map || !isFollowing) return;
    const element = createLabel(VEHICLE_CLASS, '');
    element.innerHTML = VEHICLE_ICON;
    const marker = new Marker({ element, rotationAlignment: 'map' });
    const current = { marker, pausedUntil: 0 };
    vehicleRef.current = current;
    const pause = () => (current.pausedUntil = Date.now() + FOLLOW_PAUSE_MS);
    map.on('dragstart', pause);
    return () => {
      map.off('dragstart', pause);
      current.marker.remove();
    };
  }, [map, isFollowing]);

  useEffect(() => {
    const current = vehicleRef.current;
    if (!map || !vehicle || !current) return;
    current.marker.setLngLat(vehicle).addTo(map);
    if (!current.headingFrom) {
      map.easeTo({ center: vehicle, zoom: FOLLOW_ZOOM, duration: GLIDE_MS });
      current.pausedUntil = Date.now() + GLIDE_MS;
    }
    const from = (current.headingFrom ??= vehicle);
    if (new LngLat(from.lng, from.lat).distanceTo(LngLat.convert(vehicle)) >= MIN_HEADING_M) {
      current.marker.setRotation(headingOf(from, vehicle));
      current.marker.getElement().dataset.heading = '';
      current.headingFrom = vehicle;
    }
    if (Date.now() >= current.pausedUntil) map.jumpTo({ center: vehicle });
  }, [map, vehicle]);

  useEffect(() => {
    if (!map || !route) return;
    const toData = (features: ReturnType<typeof toLine>[]) =>
      ({ type: 'FeatureCollection', features }) as const;
    map.addSource(ROUTE_ID, { type: 'geojson', data: toData(toLines(route)) });
    map.addSource(DRIVEN_ID, { type: 'geojson', data: toData([]) });

    const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const [edge, line, slow] = ROUTE_LAYERS as [string, string, string];
    map.addLayer({
      id: edge,
      type: 'line',
      source: ROUTE_ID,
      layout: round,
      paint: { 'line-color': ROUTE_COLORS.edge, 'line-width': 9 },
    });
    map.addLayer({
      id: line,
      type: 'line',
      source: ROUTE_ID,
      filter: ['!', ['get', 'isSlow']],
      layout: isFollowing ? { 'line-join': 'round' } : round,
      paint: {
        'line-color': isFollowing ? ROUTE_COLORS.ahead : ROUTE_COLORS.route,
        'line-width': 5,
        ...(isFollowing && { 'line-dasharray': [2, 0.6] }),
      },
    });
    map.addLayer({
      id: slow,
      type: 'line',
      source: ROUTE_ID,
      filter: ['get', 'isSlow'],
      layout: round,
      paint: { 'line-color': ROUTE_COLORS.slow, 'line-width': 5 },
    });
    map.addLayer({
      id: DRIVEN_ID,
      type: 'line',
      source: DRIVEN_ID,
      layout: round,
      paint: { 'line-color': ROUTE_COLORS.route, 'line-width': 5 },
    });

    const delay = findDelay(route);
    const delayMarker =
      delay &&
      new Marker({
        element: createLabel(DELAY_CLASS, delay.text),
        anchor: 'right',
        offset: [-12, 0],
      })
        .setLngLat(delay.location)
        .addTo(map);

    return () => {
      delayMarker?.remove();
      // The map may already be gone when the page is left.
      if (!map.getLayer(DRIVEN_ID)) return;
      [...ROUTE_LAYERS, DRIVEN_ID].forEach((id) => map.removeLayer(id));
      [ROUTE_ID, DRIVEN_ID].forEach((id) => map.removeSource(id));
    };
  }, [map, route, isFollowing]);

  useEffect(() => {
    if (!map || !route || !driven) return;
    map.getSource<GeoJSONSource>(DRIVEN_ID)?.setData(toLine(driven));
  }, [map, route, isFollowing, driven]);

  // Runs after the effect above, so the chosen route is there to go under.
  useEffect(() => {
    if (!map || !route || !otherRoutes?.length) return;
    map.addSource(OTHERS_ID, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: otherRoutes.map(({ id, path }) => ({ ...toLine(path), properties: { id } })),
      },
    });
    const [edge, line, touch] = OTHER_LAYERS as [string, string, string];
    const addLine = (id: string, paint: LineLayerSpecification['paint']) =>
      map.addLayer(
        {
          id,
          type: 'line',
          source: OTHERS_ID,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint,
        },
        ROUTE_LAYERS[0],
      );
    addLine(edge, { 'line-color': ROUTE_COLORS.edge, 'line-width': 8 });
    addLine(line, { 'line-color': ROUTE_COLORS.other, 'line-width': 4 });
    // Wide enough for a finger.
    addLine(touch, { 'line-color': ROUTE_COLORS.edge, 'line-width': 28, 'line-opacity': 0 });

    const select = ({ features }: MapLayerMouseEvent) =>
      onSelectRoute?.(Number(features![0]!.properties.id));
    const point = () => (map.getCanvas().style.cursor = 'pointer');
    const unpoint = () => (map.getCanvas().style.cursor = '');
    map.on('click', touch, select);
    map.on('mouseenter', touch, point);
    map.on('mouseleave', touch, unpoint);
    return () => {
      map.off('click', touch, select);
      map.off('mouseenter', touch, point);
      map.off('mouseleave', touch, unpoint);
      if (!map.getLayer(touch)) return;
      unpoint();
      OTHER_LAYERS.forEach((id) => map.removeLayer(id));
      map.removeSource(OTHERS_ID);
    };
  }, [map, route, otherRoutes, onSelectRoute, isFollowing]);

  return failed ? <MapLoadError /> : <div ref={containerRef} className="map-canvas h-full" />;
}
