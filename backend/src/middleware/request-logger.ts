import { randomUUID } from 'node:crypto';
import { pinoHttp, type Options } from 'pino-http';
import { describeError } from '../utils/describe-error.js';
import { logger } from '../utils/logger.js';

/** An allow-list of fields, so cookies, IP addresses and browser details never reach the logs. */
export const requestLoggerOptions: Options = {
  genReqId: () => randomUUID(),
  serializers: {
    err: ({ raw }) => describeError(raw),
    req: ({ id, method, url }) => ({ id, method, url }),
    res: ({ statusCode }) => ({ statusCode }),
  },
};

export const requestLogger = pinoHttp({ ...requestLoggerOptions, logger });
