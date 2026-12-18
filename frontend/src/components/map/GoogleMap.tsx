import {
  AdvancedMarker,
  APIProvider,
  Map,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { useEffect, useRef } from 'react';
import {
  DEFAULT_CENTER,
  FIT_PADDING_PX,
  FOLLOW_PAUSE_MS,
  FOLLOW_ZOOM,
  pinClass,
  ROUTE_LINE,
  VEHICLE_CLASS,
  type MapContent,
} from './map-config';
import { MapLoadError } from './MapMessage';

/** Draws the route, and keeps either everything or the driver in view. */
function RouteAndView({ points, path, vehicle }: MapContent) {
  const map = useMap();
  const isFollowing = vehicle !== undefined;
  const pausedUntil = useRef(0);

  useEffect(() => {
    if (!map || !path) return;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor: ROUTE_LINE.color,
      strokeWeight: ROUTE_LINE.width,
    });
    return () => line.setMap(null);
  }, [map, path]);

  useEffect(() => {
    const [first] = points;
    if (!map || !first || isFollowing) return;
    if (points.length === 1) {
      map.setCenter(first.location);
      map.setZoom(14);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const location of [...points.map((point) => point.location), ...(path ?? [])]) {
      bounds.extend(location);
    }
    map.fitBounds(bounds, FIT_PADDING_PX);
  }, [map, points, path, isFollowing]);

  useEffect(() => {
    if (!map || !isFollowing) return;
    map.setZoom(FOLLOW_ZOOM);
    const listener = map.addListener('dragstart', () => {
      pausedUntil.current = Date.now() + FOLLOW_PAUSE_MS;
    });
    return () => listener.remove();
  }, [map, isFollowing]);

  useEffect(() => {
    if (map && vehicle && Date.now() >= pausedUntil.current) map.setCenter(vehicle);
  }, [map, vehicle]);

  return null;
}

function MapWithContent({ points, path, vehicle }: MapContent) {
  const status = useApiLoadingStatus();
  if (status === 'FAILED' || status === 'AUTH_FAILURE') return <MapLoadError />;
  return (
    <Map
      mapId="DEMO_MAP_ID"
      defaultCenter={DEFAULT_CENTER}
      defaultZoom={12}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
    >
      {points.map(({ id, kind, number, title, location }) => (
        <AdvancedMarker key={id} position={location} title={title}>
          <div className={pinClass(kind)}>{number}</div>
        </AdvancedMarker>
      ))}
      {vehicle && (
        <AdvancedMarker position={vehicle} title="Your position">
          <div className={VEHICLE_CLASS} />
        </AdvancedMarker>
      )}
      <RouteAndView points={points} path={path} vehicle={vehicle} />
    </Map>
  );
}

export const GoogleMap = ({ apiKey, ...content }: MapContent & { apiKey: string }) => (
  <APIProvider apiKey={apiKey}>
    <MapWithContent {...content} />
  </APIProvider>
);
