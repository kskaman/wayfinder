import { manualPlanRequestSchema, planRequestSchema } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { PlanService } from '../services/plan.service.js';
import { validate } from '../utils/validate.js';

export const createPlanController = (plans: PlanService) => {
  const createPlan: RequestHandler = async (req, res) => {
    const body = validate(planRequestSchema, req, 'body');
    // The request ID links these measurements to the server log.
    res.json(await plans.plan(res.locals.userId, body, String(req.id)));
  };
  const createManualPlan: RequestHandler = async (req, res) => {
    const body = validate(manualPlanRequestSchema, req, 'body');
    res.json(await plans.planManually(res.locals.userId, body));
  };
  return { createPlan, createManualPlan };
};
