import type {
  Coordinates,
  DriveContext,
  ManualPlanRequest,
  PlanProgress,
  PlanResponse,
} from '@wayfinder/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { createManualPlan, createPlan } from '../services/plan.service';

export type PlannerInput =
  { message: string } | { chosenPlaceId: string } | { places: Omit<ManualPlanRequest, 'start'> };

/** Holds the latest answer, which stays on screen while a change to it is being planned. */
export function usePlanner(drive?: DriveContext) {
  const [response, setResponse] = useState<PlanResponse>();
  const [progress, setProgress] = useState<PlanProgress>({ step: 'understanding' });

  const request = useMutation({
    mutationFn: ({ start, ...input }: PlannerInput & { start: Coordinates }) =>
      'places' in input
        ? createManualPlan({ start, ...input.places })
        : createPlan(
            {
              start,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              conversationId: response?.conversationId,
              // Later messages continue the same conversation, which already knows the drive.
              drive: response ? undefined : drive,
              ...input,
            },
            setProgress,
          ),
    // Places chosen by hand need no AI, so their routes come first.
    onMutate: (input) =>
      setProgress({ step: 'places' in input ? 'comparing_routes' : 'understanding' }),
    onSuccess: setResponse,
  });

  const reset = () => {
    request.reset();
    setResponse(undefined);
  };
  return { response, request, progress, reset };
}
