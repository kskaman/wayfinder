import type {
  Coordinates,
  DataSource,
  Place,
  PlaceSearchRequest,
  Route,
  RouteLeg,
} from '@wayfinder/shared';

/**
 * The only way the rest of the backend reaches map data. Nothing outside
 * providers/maps knows which vendor is in use.
 */
export interface MapsProvider {
  readonly source: DataSource;
  searchPlaces(request: PlaceSearchRequest): Promise<Place[]>;

  /**
   * One driving route through every point, in the order given, using current traffic where
   * the provider has it. null means no road connects them, which is not an outage.
   *
   * `roads` has a line for each leg. With it, the route keeps to those roads, even if others
   * are faster. `headingDeg` is the way the car is going, so the route does not begin by turning
   * it around.
   */
  computeRoute(
    points: Coordinates[],
    roads?: Coordinates[][],
    headingDeg?: number,
  ): Promise<Route | null>;

  /** Like `computeRoute`, with other roads to choose from after the best one. */
  computeRoutes(points: Coordinates[]): Promise<Route[]>;

  /**
   * Driving time for every from/to pair, read as result[from][to]. Meant for comparing
   * options cheaply. It uses current traffic where the provider has it, and typical times
   * elsewhere. null means unreachable.
   */
  computeTravelTimes(from: Coordinates[], to: Coordinates[]): Promise<(RouteLeg | null)[][]>;

  /** The address at a position, on one line. null when the provider has none. */
  findAddress(location: Coordinates): Promise<string | null>;
}
