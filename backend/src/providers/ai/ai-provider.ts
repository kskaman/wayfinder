import type { z } from 'zod';

/**
 * The only way the rest of the backend reaches a language model. Nothing outside
 * providers/ai knows which vendor is in use.
 */
export interface AiProvider {
  readonly model: string;
  respond(request: AiRequest): Promise<AiResponse>;
  /** Does slow one-time work early, so the first user does not have to wait for it. */
  warmUp?(tools: readonly AiTool[]): Promise<void>;
}

export type AiTool = { name: string; description: string; input: z.ZodType };
export type AiToolCall = { id: string; name: string; input: unknown };
export type AiToolResult = { callId: string; content: string; isError: boolean };

export type AiMessage =
  | { role: 'user'; text: string }
  /** A previous reply, handed back exactly as it was received. */
  | { role: 'assistant'; raw: unknown }
  | { role: 'tool_results'; results: AiToolResult[] };

export type AiRequest = {
  system: string;
  tools: readonly AiTool[];
  messages: AiMessage[];
  signal: AbortSignal;
};

export type AiResponse = {
  /** Only a "complete" reply is safe to act on. */
  status: 'complete' | 'truncated' | 'refused';
  toolCalls: AiToolCall[];
  raw: unknown;
  usage: {
    /** Everything that was sent, including the two cached parts below. */
    inputTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    outputTokens: number;
  };
};
