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

  async getDirections({ origin, stops }: DirectionsRequest): Promise<DirectionsResponse> {
    return { source: this.maps.source, route: await this.computeRoute([origin, ...stops]) };
  }

  async computeRoute(points: Coordinates[]): Promise<Route> {
    const route = await this.maps.computeRoute(points).catch(reportOutage);
    if (!route) throw noRoute();
    return route;
  }

  computeTravelTimes(from: Coordinates[], to: Coordinates[]): Promise<(RouteLeg | null)[][]> {
    return this.maps.computeTravelTimes(from, to).catch(reportOutage);
  }
}

export const noRoute = () => new AppError('NO_ROUTE', 'No driving route connects these places.');

function reportOutage(cause: unknown): never {
  throw new AppError('MAPS_UNAVAILABLE', 'Routes are unavailable right now.', { cause });
}
