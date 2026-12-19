import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeTrip,
  deleteAllTrips,
  deleteTrip,
  getTrip,
  listTrips,
  saveProgress,
  saveTrip,
  updateTrip,
} from '../services/trip.service';

const TRIPS_KEY = ['trips'];

export const useTrips = () => useQuery({ queryKey: TRIPS_KEY, queryFn: listTrips });

export const useTrip = (tripId: string) =>
  useQuery({ queryKey: [...TRIPS_KEY, tripId], queryFn: () => getTrip(tripId) });

function useTripMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>, retry = 0) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    retry,
    onSettled: () => queryClient.invalidateQueries({ queryKey: TRIPS_KEY }),
  });
}

export const useSaveTrip = () => useTripMutation(saveTrip);
export const useChangeTrip = () => useTripMutation(changeTrip);
export const useUpdateTrip = () => useTripMutation(updateTrip);
/** Tried again by itself, because a phone on the road can lose its connection for a moment. */
export const useSaveProgress = () => useTripMutation(saveProgress, 2);
export const useDeleteTrip = () => useTripMutation(deleteTrip);
export const useDeleteAllTrips = () => useTripMutation<void, void>(deleteAllTrips);
