import { z } from 'zod';
import { dataSourceSchema } from './common.js';

export const appConfigSchema = z.object({ mapsProvider: dataSourceSchema });
export type AppConfig = z.infer<typeof appConfigSchema>;
