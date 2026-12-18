import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeTrip,
  deleteAllTrips,
  deleteTrip,
  getTrip,
  listTrips,
  saveTrip,
  updateTrip,
} from '../services/trip.service';

const TRIPS_KEY = ['trips'];

export const useTrips = () => useQuery({ queryKey: TRIPS_KEY, queryFn: listTrips });

export const useTrip = (tripId: string) =>
  useQuery({ queryKey: [...TRIPS_KEY, tripId], queryFn: () => getTrip(tripId) });

function useTripMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: TRIPS_KEY }),
  });
}

export const useSaveTrip = () => useTripMutation(saveTrip);
export const useChangeTrip = () => useTripMutation(changeTrip);
export const useUpdateTrip = () => useTripMutation(updateTrip);
export const useDeleteTrip = () => useTripMutation(deleteTrip);
export const useDeleteAllTrips = () => useTripMutation<void, void>(deleteAllTrips);
