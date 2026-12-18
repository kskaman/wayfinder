import type { SessionResponse } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import { SESSION_COOKIE } from '../config/constants.js';
import { env } from '../config/env.js';
import { sessionService } from '../services/session.service.js';

const toResponse = (session: { userId: string; expiresAt: Date }): SessionResponse => ({
  userId: session.userId,
  expiresAt: session.expiresAt.toISOString(),
});

/** Reuses the caller's session when it is still valid, so reloading keeps their history. */
export const startSession: RequestHandler = async (req, res) => {
  const existing = await sessionService.findByToken(req.cookies[SESSION_COOKIE]);
  if (existing) {
    res.json(toResponse(existing));
    return;
  }

  const { token, session } = await sessionService.start();
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.NODE_ENV === 'production',
    expires: session.expiresAt,
  });
  res.status(201).json(toResponse(session));
};
