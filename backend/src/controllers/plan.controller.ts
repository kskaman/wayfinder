import {
  manualPlanRequestSchema,
  PLAN_EVENTS_TYPE,
  planRequestSchema,
  type PlanEvent,
  type PlanProgress,
} from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { PlanService } from '../services/plan.service.js';
import { validate } from '../utils/validate.js';

export const createPlanController = (plans: PlanService) => {
  const createPlan: RequestHandler = async (req, res) => {
    const body = validate(planRequestSchema, req, 'body');
    // The request ID links these measurements to the server log.
    const plan = (onProgress?: (progress: PlanProgress) => void) =>
      plans.plan(res.locals.userId, body, String(req.id), onProgress);
    if (req.accepts(['json', PLAN_EVENTS_TYPE]) !== PLAN_EVENTS_TYPE) {
      res.json(await plan());
      return;
    }

    // Sent with the first step, so a request that fails before that still gets its status code.
    const send = (event: PlanEvent) => {
      if (!res.headersSent) res.type(PLAN_EVENTS_TYPE);
      res.write(`${JSON.stringify(event)}\n`);
    };
    send({
      type: 'done',
      response: await plan((progress) => send({ type: 'progress', progress })),
    });
    res.end();
  };
  const createManualPlan: RequestHandler = async (req, res) => {
    const body = validate(manualPlanRequestSchema, req, 'body');
    res.json(await plans.planManually(res.locals.userId, body));
  };
  return { createPlan, createManualPlan };
};
