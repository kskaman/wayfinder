import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteAllTrips, deleteTrip, listTrips, saveTrip } from '../services/trip.service';

const TRIPS_KEY = ['trips'];

export const useTrips = () => useQuery({ queryKey: TRIPS_KEY, queryFn: listTrips });

function useTripMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: TRIPS_KEY }),
  });
}

export const useSaveTrip = () => useTripMutation(saveTrip);
export const useDeleteTrip = () => useTripMutation(deleteTrip);
export const useDeleteAllTrips = () => useTripMutation<void, void>(deleteAllTrips);
