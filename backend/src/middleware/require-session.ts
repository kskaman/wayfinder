import type { RequestHandler } from 'express';
import { SESSION_COOKIE } from '../config/constants.js';
import { sessionService } from '../services/session.service.js';
import { AppError } from '../utils/app-error.js';

export const requireSession: RequestHandler = async (req, res, next) => {
  const session = await sessionService.findByToken(req.cookies[SESSION_COOKIE]);
  if (!session) throw new AppError('UNAUTHENTICATED', 'Your session has expired. Reload the page.');
  res.locals.userId = session.userId;
  next();
};
