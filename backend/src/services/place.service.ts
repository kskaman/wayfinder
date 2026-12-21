import type {
  Coordinates,
  Place,
  PlaceSearchRequest,
  PlaceSearchResponse,
} from '@wayfinder/shared';
import { CONVERSATION_TTL_MS, MAX_FOUND_PLACES } from '../config/constants.js';
import type { MapsProvider } from '../providers/maps/index.js';
import { AppError } from '../utils/app-error.js';
import { ExpiringMap } from '../utils/expiring-map.js';
import { logger } from '../utils/logger.js';

export class PlaceService {
  /** In memory only, because providers do not allow us to store what was found. */
  private readonly foundByUser = new ExpiringMap<Place>(CONVERSATION_TTL_MS, MAX_FOUND_PLACES);

  constructor(private readonly maps: MapsProvider) {}

  async search(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
    try {
      return { source: this.maps.source, places: await this.maps.searchPlaces(request) };
    } catch (cause) {
      // Covers timeouts, network failures and responses in an unexpected shape.
      throw new AppError('MAPS_UNAVAILABLE', 'Place search is unavailable right now.', { cause });
    }
  }

  /** A search by the user, who then chooses a place by its ID. */
  async searchForUser(userId: string, request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
    const response = await this.search(request);
    for (const place of response.places) this.foundByUser.set(`${userId} ${place.placeId}`, place);
    return response;
  }

  /** The address at a position. null if there is none, or the provider cannot be reached. */
  async findAddress(location: Coordinates): Promise<string | null> {
    try {
      return await this.maps.findAddress(location);
    } catch (err) {
      logger.warn({ err }, 'Could not find an address');
      return null;
    }
  }

  /** Only a place that this user found, so that a made-up one cannot get into a trip. */
  findForUser(userId: string, placeId: string): Place {
    const place = this.foundByUser.get(`${userId} ${placeId}`);
    if (!place) {
      throw new AppError('NOT_FOUND', 'That place has expired. Please search for it again.');
    }
    return place;
  }
}
