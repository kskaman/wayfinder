import { Router } from 'express';
import { createPlanController } from '../controllers/plan.controller.js';
import { planRateLimit } from '../middleware/rate-limit.js';
import type { PlanService } from '../services/plan.service.js';

export const planRoutes = (plans: PlanService) =>
  Router().post('/', planRateLimit(), createPlanController(plans).createPlan);
