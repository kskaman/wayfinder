import { Router } from 'express';
import { createPlanController } from '../controllers/plan.controller.js';
import { mapsRateLimit, planRateLimit } from '../middleware/rate-limit.js';
import type { PlanService } from '../services/plan.service.js';

export function planRoutes(plans: PlanService) {
  const { createPlan, createManualPlan } = createPlanController(plans);
  return Router()
    .post('/', planRateLimit(), createPlan)
    .post('/manual', mapsRateLimit(), createManualPlan);
}
