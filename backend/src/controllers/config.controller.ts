import type { AppConfig, DataSource } from '@wayfinder/shared';
import type { RequestHandler } from 'express';

/** Tells the frontend which map to draw, so it always matches the search results. */
export const createConfigController = (mapsProvider: DataSource) => {
  const getConfig: RequestHandler = (_req, res) => {
    res.json({ mapsProvider } satisfies AppConfig);
  };
  return { getConfig };
};
