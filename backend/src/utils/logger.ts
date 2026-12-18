import { pino } from 'pino';
import { env } from '../config/env.js';
import { describeError } from './describe-error.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  serializers: { err: describeError },
});
