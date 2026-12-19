import type {
  Coordinates,
  DirectionsRequest,
  DirectionsResponse,
  Route,
  RouteLeg,
} from '@wayfinder/shared';
import type { MapsProvider } from '../providers/maps/index.js';
import { AppError } from '../utils/app-error.js';

export class DirectionsService {
  constructor(private readonly maps: MapsProvider) {}

  async getDirections({ origin, stops, roads }: DirectionsRequest): Promise<DirectionsResponse> {
    return { source: this.maps.source, route: await this.computeRoute([origin, ...stops], roads) };
  }

  async computeRoute(points: Coordinates[], roads?: Coordinates[][]): Promise<Route> {
    const route = await this.maps.computeRoute(points, roads).catch(reportOutage);
    if (!route) throw noRoute();
    return route;
  }

  /** The best route, then other roads past the same stops. */
  async computeRoutes(points: Coordinates[]): Promise<[Route, ...Route[]]> {
    const [best, ...others] = await this.maps.computeRoutes(points).catch(reportOutage);
    if (!best) throw noRoute();
    return [best, ...others];
  }

  computeTravelTimes(from: Coordinates[], to: Coordinates[]): Promise<(RouteLeg | null)[][]> {
    return this.maps.computeTravelTimes(from, to).catch(reportOutage);
  }
}

export const noRoute = () => new AppError('NO_ROUTE', 'No driving route connects these places.');

function reportOutage(cause: unknown): never {
  throw new AppError('MAPS_UNAVAILABLE', 'Routes are unavailable right now.', { cause });
}
