import type { StyleSpecification } from 'maplibre-gl';

export const styleUrl = (apiKey: string) =>
  'https://api.tomtom.com/style/1/style/22.2.1-9' +
  `?key=${encodeURIComponent(apiKey)}&map=2/basic_street-light&poi=2/poi_light`;

/** TomTom's colors by hue: [layers, hue, the color to use instead]. */
const RECOLOR: [layers: RegExp, hue: RegExp, color: string][] = [
  // Yellow highways would compete with the orange route.
  [/./, /\(37, *[\d.]+%, *[\d.]+%/g, '(100, 5%, 70%'],
  [/./, /\(47, *[\d.]+%, *[\d.]+%/g, '(100, 10%, 100%'],
  [/^Landcover - Built-up/, /\((?:45|210), *[\d.]+%, *[\d.]+%/g, '(100, 16%, 93%'],
  [/^background|^Landcover/, /\((?:45|60|75), *[\d.]+%, *[\d.]+%/g, '(100, 38%, 91%'],
];

/** The same map, but quiet: pale green land, gray roads, and no icons of shops and hotels. */
export const quietStyle = (style: StyleSpecification): StyleSpecification => ({
  ...style,
  layers: style.layers
    .filter(({ id }) => !id.startsWith('POI'))
    .map((layer) => {
      const recolored = RECOLOR.filter(([layers]) => layers.test(layer.id)).reduce(
        (text, [, hue, color]) => text.replace(hue, color),
        JSON.stringify(layer),
      );
      return JSON.parse(recolored) as typeof layer;
    }),
});
