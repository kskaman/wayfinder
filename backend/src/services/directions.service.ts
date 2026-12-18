import type {
  Coordinates,
  DirectionsRequest,
  DirectionsResponse,
  RequirementStatus,
  Route,
} from '@wayfinder/shared';
import type { MapsProvider } from '../providers/maps/index.js';
import { AppError } from '../utils/app-error.js';

export class DirectionsService {
  constructor(private readonly maps: MapsProvider) {}

  async getDirections({ origin, stops }: DirectionsRequest): Promise<DirectionsResponse> {
    const route = await this.computeRoute([origin, ...stops.map((stop) => stop.location)]);
    return {
      source: this.maps.source,
      route,
      stops: stops.map((stop) => ({
        accessibleParking: checkRequirement(
          stop.accessibleParkingRequired,
          stop.wheelchairAccessibleParking,
        ),
      })),
    };
  }

  private async computeRoute(points: Coordinates[]): Promise<Route> {
    let route: Route | null;
    try {
      route = await this.maps.computeRoute(points);
    } catch (cause) {
      throw new AppError('MAPS_UNAVAILABLE', 'Routes are unavailable right now.', { cause });
    }
    if (!route) throw new AppError('NO_ROUTE', 'No driving route connects these places.');
    return route;
  }
}

/** Missing data is reported as missing. It never counts as a yes or a no. */
export function checkRequirement(required: boolean, available: boolean | null): RequirementStatus {
  if (!required) return 'not_required';
  if (available === null) return 'not_confirmed';
  return available ? 'met' : 'not_met';
}
