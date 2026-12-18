import type { RequestHandler } from 'express';
import { pool } from '../db/client.js';

export const getHealth: RequestHandler = async (req, res) => {
  try {
    await pool.query('select 1');
    res.json({ status: 'ok', database: 'up' });
  } catch (err) {
    req.log.error({ err }, 'Health check could not reach the database');
    res.status(503).json({ status: 'degraded', database: 'down' });
  }
};
