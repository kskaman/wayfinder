import {
  AdvancedMarker,
  APIProvider,
  Map,
  Pin,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { useEffect } from 'react';
import { DEFAULT_CENTER, FIT_PADDING_PX, PIN_COLORS, type MapPoint } from './map-config';
import { MapLoadError } from './MapMessage';

type GoogleMapProps = { apiKey: string; points: MapPoint[] };

/** Keeps every chosen point in view. */
function FitToPoints({ points }: { points: MapPoint[] }) {
  const map = useMap();

  useEffect(() => {
    const [first] = points;
    if (!map || !first) return;
    if (points.length === 1) {
      map.setCenter(first.location);
      map.setZoom(14);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const point of points) bounds.extend(point.location);
    map.fitBounds(bounds, FIT_PADDING_PX);
  }, [map, points]);

  return null;
}

function MapWithPoints({ points }: { points: MapPoint[] }) {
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
      {points.map(({ id, title, location }) => (
        <AdvancedMarker key={id} position={location} title={title}>
          <Pin background={PIN_COLORS[id]} borderColor="#ffffff" glyphColor="#ffffff" />
        </AdvancedMarker>
      ))}
      <FitToPoints points={points} />
    </Map>
  );
}

export const GoogleMap = ({ apiKey, points }: GoogleMapProps) => (
  <APIProvider apiKey={apiKey}>
    <MapWithPoints points={points} />
  </APIProvider>
);
