import type { Trip } from '@wayfinder/shared';
import { MAX_TRIPS_LISTED } from '../config/constants.js';
import { tripModel } from '../models/trip.model.js';
import { AppError } from '../utils/app-error.js';

type TripRow = Awaited<ReturnType<typeof tripModel.listByUser>>[number];

export const toTrip = (row: TripRow): Trip => ({
  id: row.id,
  status: row.status,
  arriveBy: row.arriveBy?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  stops: row.stops.map(({ position, kind, label, placeId, placeSource }) => ({
    position,
    kind,
    label,
    placeId,
    placeSource,
  })),
});

export const tripService = {
  async list(userId: string): Promise<Trip[]> {
    return (await tripModel.listByUser(userId, MAX_TRIPS_LISTED)).map(toTrip);
  },

  async remove(userId: string, tripId: string) {
    // Same answer whether the trip is missing or belongs to someone else.
    if (!(await tripModel.deleteOne(userId, tripId))) {
      throw new AppError('NOT_FOUND', 'That trip does not exist.');
    }
  },

  removeAll(userId: string) {
    return tripModel.deleteAllByUser(userId);
  },
};
