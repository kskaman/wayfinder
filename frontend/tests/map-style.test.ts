import type { StyleSpecification } from 'maplibre-gl';
import { expect, it } from 'vitest';
import { quietStyle } from '../src/components/map/map-style';

it('turns yellow highways gray, removes shop icons, and leaves the rest alone', () => {
  const water = {
    id: 'Water',
    type: 'fill',
    source: 's',
    paint: { 'fill-color': 'hsl(200, 60%, 80%)' },
  };
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: 'Road', type: 'line', source: 's', paint: { 'line-color': 'hsla(37, 80%, 60%, 1)' } },
      water,
      { id: 'POI - Basic', type: 'symbol', source: 's' },
    ],
  } as StyleSpecification;
  const { layers } = quietStyle(style);
  expect(layers.map(({ id }) => id)).toEqual(['Road', 'Water']);
  expect(layers[0]).toMatchObject({ paint: { 'line-color': 'hsla(100, 5%, 70%, 1)' } });
  expect(layers[1]).toEqual(water);
});
