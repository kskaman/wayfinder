import { env } from '../../config/env.js';
import type { AiProvider } from './ai-provider.js';
import { ClaudeProvider } from './claude-provider.js';

/** Without a key the app still runs: planning by text is off, choosing places by hand works. */
export const createAiProvider = (): AiProvider | null =>
  env.ANTHROPIC_API_KEY ? new ClaudeProvider(env.ANTHROPIC_API_KEY, env.CLAUDE_MODEL) : null;

export type * from './ai-provider.js';
