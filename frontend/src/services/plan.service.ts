import {
  planResponseSchema,
  type ManualPlanRequest,
  type PlanRequestBody,
} from '@wayfinder/shared';
import { apiClient } from './api-client';

export const createPlan = (body: PlanRequestBody) =>
  apiClient.post('/plans', planResponseSchema, body);
export const createManualPlan = (body: ManualPlanRequest) =>
  apiClient.post('/plans/manual', planResponseSchema, body);
