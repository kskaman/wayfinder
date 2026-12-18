import { LngLatBounds, Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_CENTER, FIT_PADDING_PX, PIN_COLORS, type MapPoint } from './map-config';
import { MapLoadError } from './MapMessage';

setWorkerUrl(workerUrl);

const styleUrl = (apiKey: string) =>
  'https://api.tomtom.com/style/1/style/22.2.1-9' +
  `?key=${encodeURIComponent(apiKey)}&map=2/basic_street-light&poi=2/poi_light`;

type TomTomMapProps = { apiKey: string; points: MapPoint[] };

/** TomTom's map style, drawn with the open-source MapLibre library. */
export default function TomTomMap({ apiKey, points }: TomTomMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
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
    instance.on('style.load', () => (hasStyle = true));
    instance.on('error', () => {
      if (!hasStyle) setFailed(true);
    });

    setMap(instance);
    return () => {
      setMap(undefined);
      instance.remove();
    };
  }, [apiKey]);

  useEffect(() => {
    const [first] = points;
    if (!map || !first) return;

    const markers = points.map(({ id, title, location }) => {
      const marker = new Marker({ color: PIN_COLORS[id] }).setLngLat(location).addTo(map);
      marker.getElement().title = title;
      return marker;
    });

    if (points.length === 1) {
      map.jumpTo({ center: first.location, zoom: 13 });
    } else {
      const bounds = new LngLatBounds();
      for (const point of points) bounds.extend(point.location);
      map.fitBounds(bounds, { padding: FIT_PADDING_PX });
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [map, points]);

  return failed ? <MapLoadError /> : <div ref={containerRef} className="h-full" />;
}
