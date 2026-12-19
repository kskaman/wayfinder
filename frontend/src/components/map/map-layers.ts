import type { Coordinates } from '@wayfinder/shared';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { ROUTE_COLORS, type MapContent } from './map-config';
import { circleAround } from './map-motion';

type Features = Extract<Parameters<GeoJSONSource['setData']>[0], { type: 'FeatureCollection' }>;
type Feature = Features['features'][number];

const SOURCES = ['accuracy', 'others', 'route', 'driven'] as const;
/** Wide and invisible, so that a finger can hit the line of another route. */
export const TOUCH_LAYER = 'others-touch';

const toPairs = (path: Coordinates[]) => path.map(({ lat, lng }) => [lng, lat]);
const toLine = (path: Coordinates[], properties: Feature['properties'] = {}): Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates: toPairs(path) },
});

const setFeatures = (map: Map, source: (typeof SOURCES)[number], features: Feature[]) =>
  map.getSource<GeoJSONSource>(source)?.setData({ type: 'FeatureCollection', features });

/**
 * Adds every line once, still empty. After that only their data changes, so the old line stays
 * on screen until the new one is ready.
 */
export function addLayers(map: Map) {
  for (const id of SOURCES) {
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  }
  map.addLayer({
    id: 'accuracy',
    type: 'fill',
    source: 'accuracy',
    paint: { 'fill-color': ROUTE_COLORS.me, 'fill-opacity': 0.14 },
  });

  type Line = [id: string, source: string, color: string, width: number];
  const lines: Line[] = [
    ['others-edge', 'others', ROUTE_COLORS.edge, 8],
    ['others-line', 'others', ROUTE_COLORS.other, 4],
    [TOUCH_LAYER, 'others', ROUTE_COLORS.edge, 28],
    ['route-edge', 'route', ROUTE_COLORS.edge, 9],
    ['route-line', 'route', ROUTE_COLORS.route, 5],
    ['route-slow', 'route', ROUTE_COLORS.slow, 5],
    ['driven-line', 'driven', ROUTE_COLORS.route, 5],
  ];
  for (const [id, source, color, width] of lines) {
    map.addLayer({
      id,
      type: 'line',
      source,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width },
    });
  }
  map.setPaintProperty(TOUCH_LAYER, 'line-opacity', 0);
  map.setFilter('route-line', ['!', ['get', 'isSlow']]);
  map.setFilter('route-slow', ['get', 'isSlow']);
}

export function drawAccuracy(map: Map, me: MapContent['me']) {
  const ring = me?.accuracyM && toPairs(circleAround(me.location, me.accuracyM));
  setFeatures(
    map,
    'accuracy',
    ring
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]
      : [],
  );
}

/** The whole route, then its slow parts, which are drawn on top. */
export function drawRoute(map: Map, route: MapContent['route'], isDriving: boolean) {
  // Dashes ahead of the car, so that orange shows how far the trip has come.
  map.setPaintProperty(
    'route-line',
    'line-color',
    isDriving ? ROUTE_COLORS.ahead : ROUTE_COLORS.route,
  );
  map.setPaintProperty('route-line', 'line-dasharray', isDriving ? [2, 0.6] : undefined);
  map.setLayoutProperty('route-line', 'line-cap', isDriving ? 'butt' : 'round');
  if (!route) return setFeatures(map, 'route', []);
  const { path, traffic } = route;
  setFeatures(map, 'route', [
    toLine(path, { isSlow: false }),
    ...(traffic?.slowParts ?? []).map(({ from, to }) =>
      toLine(path.slice(from, to + 1), { isSlow: true }),
    ),
  ]);
}

export const drawDriven = (map: Map, path: Coordinates[]) =>
  setFeatures(map, 'driven', path.length > 1 ? [toLine(path)] : []);

export const drawOthers = (map: Map, others: MapContent['otherRoutes'] = []) =>
  setFeatures(
    map,
    'others',
    others.map(({ id, path }) => toLine(path, { id })),
  );
