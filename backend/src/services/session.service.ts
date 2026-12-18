import { SESSION_TTL_MS } from '../config/constants.js';
import { sessionModel } from '../models/session.model.js';
import { createToken, hashToken } from '../utils/tokens.js';

export const sessionService = {
  async start() {
    const token = createToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const session = await sessionModel.createWithNewUser(hashToken(token), expiresAt);
    return { token, session };
  },

  async findByToken(token: unknown) {
    return typeof token === 'string' ? sessionModel.findActive(hashToken(token)) : undefined;
  },
};
