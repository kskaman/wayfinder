import {
  AdvancedMarker,
  APIProvider,
  Map,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { useEffect } from 'react';
import {
  DEFAULT_CENTER,
  FIT_PADDING_PX,
  pinClass,
  ROUTE_LINE,
  type MapContent,
} from './map-config';
import { MapLoadError } from './MapMessage';

/** Draws the route and keeps everything in view. */
function RouteAndView({ points, path }: MapContent) {
  const map = useMap();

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
    if (!map || !first) return;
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
  }, [map, points, path]);

  return null;
}

function MapWithContent({ points, path }: MapContent) {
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
      <RouteAndView points={points} path={path} />
    </Map>
  );
}

export const GoogleMap = ({ apiKey, ...content }: MapContent & { apiKey: string }) => (
  <APIProvider apiKey={apiKey}>
    <MapWithContent {...content} />
  </APIProvider>
);
