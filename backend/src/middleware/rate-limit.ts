import { rateLimit } from 'express-rate-limit';
import { API_RATE_LIMIT, MAPS_RATE_LIMIT, PLAN_RATE_LIMIT } from '../config/constants.js';
import { AppError } from '../utils/app-error.js';

// Factories, so each app instance (and each test) starts with its own counters.
const createLimiter = (options: { windowMs: number; limit: number }) =>
  rateLimit({
    ...options,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError('RATE_LIMITED', 'Too many requests. Wait a minute and try again.')),
  });

export const apiRateLimit = () => createLimiter(API_RATE_LIMIT);
export const mapsRateLimit = () => createLimiter(MAPS_RATE_LIMIT);
export const planRateLimit = () => createLimiter(PLAN_RATE_LIMIT);
