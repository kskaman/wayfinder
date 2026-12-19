import {
  PLAN_EVENTS_TYPE,
  planEventSchema,
  planResponseSchema,
  type ManualPlanRequest,
  type PlanProgress,
  type PlanRequestBody,
} from '@wayfinder/shared';
import { apiClient, toRequestError } from './api-client';

/** Reports each step while the server works on it. */
export const createPlan = (body: PlanRequestBody, onProgress: (progress: PlanProgress) => void) =>
  apiClient.postForEvents(
    '/plans',
    { accept: PLAN_EVENTS_TYPE, schema: planEventSchema },
    body,
    (event) => {
      if (event.type === 'error') throw toRequestError(event);
      if (event.type === 'done') return event.response;
      onProgress(event.progress);
    },
  );
export const createManualPlan = (body: ManualPlanRequest) =>
  apiClient.post('/plans/manual', planResponseSchema, body);
