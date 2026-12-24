import { Failure, pay, type Provider } from './meter.ts';

const URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-5-5';
/** What it thinks counts too. An answer that reaches it is cut, and isn't used. */
const MAX_TOKENS = 2_000;
/** Millionths of a dollar for each token, for requests of up to 100,000. What a message can cost keeps them far below. */
const PRICE = { input: 0.1, write: 0.125, read: 0.01, output: 0.5 } as const;
/** What the provider adds for the tools. */
const ADDED_TOKENS = 500;

export type Block = { type: string } & Record<string, unknown>;
export interface Message { role: 'user' | 'assistant'; content: string | readonly Block[] }
export interface Tool { name: string; description: string; input_schema: Record<string, unknown> }

/** One turn of Claude. Anything but an answer or the use of a tool is a failure: a refusal, or an answer that was cut. */
export async function askClaude({ system, tools, messages, canUseTools }: { system: string; tools: readonly Tool[]; messages: readonly Message[]; canUseTools: boolean }, provider: Provider): Promise<{ content: Block[]; stop: 'end_turn' | 'tool_use' }> {
  const { content, stop_reason: stop } = await pay({
    name: 'claude', url: URL, headers: { 'x-api-key': provider.key, 'anthropic-version': '2026-10-21' },
    body: {
      model: MODEL, max_tokens: MAX_TOKENS, output_config: { effort: 'low' },
      // Every message begins with the same tools and rules, so from the second request on they cost a tenth.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: tools.map((tool) => ({ ...tool, strict: true })), tool_choice: { type: canUseTools ? 'auto' : 'none' }, messages,
    },
    worst: (bytes) => (bytes + ADDED_TOKENS) * PRICE.write + MAX_TOKENS * PRICE.output,
    cost: (usage) => {
      const of = (name: string) => usage.get(name) ?? 0;
      return of('input_tokens') * PRICE.input + of('cache_creation_input_tokens') * PRICE.write + of('cache_read_input_tokens') * PRICE.read + of('output_tokens') * PRICE.output;
    },
  }, provider);
  if (!Array.isArray(content) || !content.every((block): block is Block => typeof block === 'object' && block !== null && typeof (block as Block).type === 'string')) throw new Failure('claude shape');
  if (stop !== 'end_turn' && stop !== 'tool_use') throw new Failure('claude stopped');
  return { content, stop };
}
