import type { Coordinates } from '@wayfinder/shared';
import { LngLatBounds, Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CENTER,
  FIT_PADDING_PX,
  FOLLOW_PAUSE_MS,
  FOLLOW_ZOOM,
  pinClass,
  ROUTE_LINE,
  VEHICLE_CLASS,
  type MapContent,
  type MapPoint,
} from './map-config';
import { MapLoadError } from './MapMessage';

setWorkerUrl(workerUrl);

const styleUrl = (apiKey: string) =>
  'https://api.tomtom.com/style/1/style/22.2.1-9' +
  `?key=${encodeURIComponent(apiKey)}&map=2/basic_street-light&poi=2/poi_light`;

const ROUTE_ID = 'route';

function createPin({ kind, number, title }: MapPoint) {
  const pin = document.createElement('div');
  pin.className = pinClass(kind);
  pin.textContent = String(number ?? '');
  pin.title = title;
  return pin;
}

/** The whole route, then its slow parts, which are drawn on top. */
function toLines({ path, traffic }: NonNullable<MapContent['route']>) {
  const toLine = (part: Coordinates[], isSlow: boolean) => ({
    type: 'Feature' as const,
    properties: { isSlow },
    geometry: { type: 'LineString' as const, coordinates: part.map(({ lat, lng }) => [lng, lat]) },
  });
  const slowParts = traffic?.slowParts ?? [];
  return [
    toLine(path, false),
    ...slowParts.map(({ from, to }) => toLine(path.slice(from, to + 1), true)),
  ];
}

/** TomTom's map style, drawn with the open-source MapLibre library. */
export default function TomTomMap(props: MapContent & { apiKey: string }) {
  const { apiKey, points, route, vehicle } = props;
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
        style: styleUrl(apiKey),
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
      setMap(instance);
    });
    instance.on('error', () => {
      if (!hasStyle) setFailed(true);
    });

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

    if (isFollowing) {
      // The view belongs to the driver.
    } else if (points.length === 1) {
      map.jumpTo({ center: first.location, zoom: 13 });
    } else {
      const bounds = new LngLatBounds();
      for (const location of [...points.map((point) => point.location), ...(route?.path ?? [])]) {
        bounds.extend(location);
      }
      map.fitBounds(bounds, { padding: FIT_PADDING_PX });
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [map, points, route, isFollowing]);

  const vehicleRef = useRef<{ marker: Marker; pausedUntil: number }>(undefined);
  useEffect(() => {
    if (!map || !isFollowing) return;
    const element = document.createElement('div');
    element.className = VEHICLE_CLASS;
    const current = { marker: new Marker({ element }), pausedUntil: 0 };
    vehicleRef.current = current;
    const pause = () => (current.pausedUntil = Date.now() + FOLLOW_PAUSE_MS);
    map.on('dragstart', pause);
    map.setZoom(FOLLOW_ZOOM);
    return () => {
      map.off('dragstart', pause);
      current.marker.remove();
    };
  }, [map, isFollowing]);

  useEffect(() => {
    const current = vehicleRef.current;
    if (!map || !vehicle || !current) return;
    current.marker.setLngLat(vehicle).addTo(map);
    if (Date.now() >= current.pausedUntil) map.jumpTo({ center: vehicle });
  }, [map, vehicle]);

  useEffect(() => {
    if (!map || !route) return;
    map.addSource(ROUTE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: toLines(route) },
    });
    map.addLayer({
      id: ROUTE_ID,
      type: 'line',
      source: ROUTE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['get', 'isSlow'], ROUTE_LINE.slowColor, ROUTE_LINE.color],
        'line-width': ROUTE_LINE.width,
      },
    });
    return () => {
      // The map may already be gone when the page is left.
      if (!map.getLayer(ROUTE_ID)) return;
      map.removeLayer(ROUTE_ID);
      map.removeSource(ROUTE_ID);
    };
  }, [map, route]);

  return failed ? <MapLoadError /> : <div ref={containerRef} className="h-full" />;
}
