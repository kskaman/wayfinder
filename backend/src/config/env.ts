import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
// Variables that are already set win over the file, which is how tests override it.
if (existsSync(envFile)) process.loadEnvFile(envFile);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z.string().min(1),
    MAPS_PROVIDER: z.enum(['simulated', 'google', 'tomtom']).default('simulated'),
    GOOGLE_MAPS_SERVER_KEY: z.string().optional(),
    TOMTOM_SERVER_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    CLAUDE_MODEL: z.string().min(1).default('claude-opus-5-5'),
  })
  .refine((env) => env.MAPS_PROVIDER !== 'google' || env.GOOGLE_MAPS_SERVER_KEY, {
    path: ['GOOGLE_MAPS_SERVER_KEY'],
    message: 'Required when MAPS_PROVIDER is "google"',
  })
  .refine((env) => env.MAPS_PROVIDER !== 'tomtom' || env.TOMTOM_SERVER_KEY, {
    path: ['TOMTOM_SERVER_KEY'],
    message: 'Required when MAPS_PROVIDER is "tomtom"',
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Names and reasons only: values could be secrets.
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment. Check your .env file:\n${problems.join('\n')}`);
}

export const env = parsed.data;
