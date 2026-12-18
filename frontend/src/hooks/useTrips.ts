import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteAllTrips, deleteTrip, listTrips } from '../services/trip.service';

const TRIPS_KEY = ['trips'];

export const useTrips = () => useQuery({ queryKey: TRIPS_KEY, queryFn: listTrips });

function useTripMutation<T>(mutationFn: (input: T) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: TRIPS_KEY }),
  });
}

export const useDeleteTrip = () => useTripMutation(deleteTrip);
export const useDeleteAllTrips = () => useTripMutation<void>(deleteAllTrips);
