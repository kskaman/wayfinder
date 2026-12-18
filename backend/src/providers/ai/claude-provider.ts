import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';
import { z } from 'zod';
import type { AiMessage, AiProvider, AiRequest, AiResponse, AiTool } from './ai-provider.js';

const MAX_TOKENS = 4_000;
/** The prepared format is shared between models, so the cheapest one can prepare it. */
const WARM_UP_MODEL = 'claude-haiku-5-5';

export class ClaudeProvider implements AiProvider {
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    // One quick retry for a busy server. The caller's signal still limits the total time.
    this.client = new Anthropic({ apiKey, maxRetries: 1 });
  }

  async respond({ system, tools, messages, signal }: AiRequest): Promise<AiResponse> {
    const response = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: 'low' },
        // Tools and instructions never change, so repeats are read from the cache at a discount.
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        tools: tools.map(toClaudeTool),
        messages: messages.map(toClaudeMessage),
      },
      { signal },
    );

    const { usage } = response;
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
    return {
      status: toStatus(response.stop_reason),
      toolCalls: response.content
        .filter((block) => block.type === 'tool_use')
        .map(({ id, name, input }) => ({ id, name, input })),
      raw: response.content,
      usage: {
        // Claude counts cached tokens separately.
        inputTokens: usage.input_tokens + cacheReadTokens + cacheWriteTokens,
        cacheReadTokens,
        cacheWriteTokens,
        outputTokens: usage.output_tokens,
      },
    };
  }

  /**
   * Claude needs 5 to 10 seconds to prepare a tool format it has not seen in the last day.
   * Measured on 2026-12-18: the first request took 11.2 s without this and 1.4 s with it.
   */
  async warmUp(tools: readonly AiTool[]): Promise<void> {
    await this.client.messages.create({
      model: WARM_UP_MODEL,
      max_tokens: 1,
      tools: tools.map(toClaudeTool),
      messages: [{ role: 'user', content: 'Hello' }],
    });
  }
}

/** "strict" makes Claude follow the schema. Limits it cannot express are checked by us. */
const toClaudeTool = ({ name, description, input }: AiTool): Anthropic.Tool => ({
  name,
  description,
  strict: true,
  input_schema: transformJSONSchema(z.toJSONSchema(input)) as Anthropic.Tool.InputSchema,
});

function toClaudeMessage(message: AiMessage): Anthropic.MessageParam {
  switch (message.role) {
    case 'user':
      return { role: 'user', content: message.text };
    case 'assistant':
      return { role: 'assistant', content: message.raw as Anthropic.ContentBlockParam[] };
    case 'tool_results':
      return {
        role: 'user',
        content: message.results.map(({ callId, content, isError }) => ({
          type: 'tool_result' as const,
          tool_use_id: callId,
          content,
          is_error: isError,
        })),
      };
  }
}

function toStatus(stopReason: Anthropic.Message['stop_reason']): AiResponse['status'] {
  if (stopReason === 'refusal') return 'refused';
  if (stopReason === 'tool_use' || stopReason === 'end_turn') return 'complete';
  return 'truncated';
}
