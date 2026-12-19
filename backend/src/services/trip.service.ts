import type {
  SaveProgressRequest,
  Trip,
  TripDetail,
  TripStatus,
  UpdateTripRequest,
} from '@wayfinder/shared';
import { MAX_TRIPS_LISTED } from '../config/constants.js';
import { tripModel } from '../models/trip.model.js';
import { AppError } from '../utils/app-error.js';

export type TripRow = Awaited<ReturnType<typeof tripModel.listByUser>>[number];

export const toTrip = (row: TripRow): Trip => ({
  id: row.id,
  status: row.status,
  arriveBy: row.arriveBy?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  stops: row.stops.map(({ position, kind, label, placeId, placeSource, done }) => ({
    position,
    kind,
    label,
    placeId,
    placeSource,
    done,
  })),
});

/** Where a trip may come from. Repeating a change is allowed, so a retry is harmless. */
const ALLOWED_FROM: Record<UpdateTripRequest['status'], TripStatus[]> = {
  active: ['confirmed', 'active'],
  completed: ['active', 'completed'],
  cancelled: ['confirmed', 'active', 'cancelled'],
};

export const tripNotFound = () => new AppError('NOT_FOUND', 'That trip does not exist.');

export const tripService = {
  async get(userId: string, tripId: string): Promise<TripDetail> {
    const row = await tripModel.findById(userId, tripId);
    if (!row) throw tripNotFound();
    const trip = toTrip(row);
    const stops = row.stops.map(({ lat, lng, visitS, coordinatesExpireAt }, i) => {
      const isUsable = coordinatesExpireAt !== null && coordinatesExpireAt > new Date();
      const location = isUsable && lat !== null && lng !== null ? { lat, lng } : null;
      return { ...trip.stops[i]!, location, visitS };
    });
    return { ...trip, stops };
  },

  async updateStatus(userId: string, tripId: string, { status }: UpdateTripRequest): Promise<Trip> {
    const from = ALLOWED_FROM[status];
    const isUpdated =
      status === 'active'
        ? await tripModel.start(userId, tripId, from)
        : await tripModel.updateStatus(userId, tripId, from, status);
    if (isUpdated && status !== 'active') await tripModel.forgetPlaces({ tripId });
    const row = await tripModel.findById(userId, tripId);
    if (!row) throw tripNotFound();
    if (!isUpdated) {
      throw new AppError('CONFLICT', `This trip is already ${row.status}. Plan a new one instead.`);
    }
    return toTrip(row);
  },

  /** Safe to repeat, and to call late: a later stop covers the ones before it. */
  async saveProgress(
    userId: string,
    tripId: string,
    { stopsDone }: SaveProgressRequest,
  ): Promise<Trip> {
    const isSaved = await tripModel.markDone(userId, tripId, stopsDone);
    const row = await tripModel.findById(userId, tripId);
    if (!row) throw tripNotFound();
    if (!isSaved) throw new AppError('CONFLICT', 'This trip is not being driven.');
    return toTrip(row);
  },

  async list(userId: string): Promise<Trip[]> {
    return (await tripModel.listByUser(userId, MAX_TRIPS_LISTED)).map(toTrip);
  },

  async remove(userId: string, tripId: string) {
    // Same answer whether the trip is missing or belongs to someone else.
    if (!(await tripModel.deleteOne(userId, tripId))) {
      throw tripNotFound();
    }
  },

  removeAll(userId: string) {
    return tripModel.deleteAllByUser(userId);
  },
};
