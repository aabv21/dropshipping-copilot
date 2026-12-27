import { Failure, pay, type Provider } from './meter.ts';

const URL = 'https://api.anthropic.com/v1/messages';
interface Model {
  id: string;
  /** What it thinks counts too. An answer that reaches it is cut, and isn't used. */
  most: number;
  /** Millionths of a dollar for each token. */
  price: Readonly<Record<'input' | 'write' | 'read' | 'output', number>>;
}
/** To talk. The price is for requests of up to 100,000 tokens: what a message can cost keeps them far below. */
const TALKS: Model = { id: 'claude-haiku-5-5', most: 2_000, price: { input: 0.1, write: 0.125, read: 0.01, output: 0.5 } };
/** To write what other people will read, a few times a month. */
const WRITES: Model = { id: 'claude-sonnet-5-6', most: 3_000, price: { input: 2, write: 2.5, read: 0.1, output: 10 } };
/** What the provider adds for the tools, or for the shape of the answer. */
const ADDED_TOKENS = 500;
/** The most a picture has, whatever its size. It is counted by what it measures and not by its bytes. */
const PICTURE_TOKENS = 4_784;

export type Block = { type: string } & Record<string, unknown>;
export interface Message { role: 'user' | 'assistant'; content: string | readonly Block[] }
export interface Tool { name: string; description: string; input_schema: Record<string, unknown> }

/** One request. Whatever it brings has to be looked at with the reason it stopped. `picture` is the one the body has, if any. */
async function request({ id, most, price }: Model, { config, ...body }: { config?: object } & Record<string, unknown>, provider: Provider, picture = ''): Promise<{ content: Block[]; stop: unknown }> {
  const { content, stop_reason: stop } = await pay({
    name: 'claude', url: URL, headers: { 'x-api-key': provider.key, 'anthropic-version': '2026-10-21' },
    body: { model: id, max_tokens: most, output_config: { effort: 'low', ...config }, ...body },
    worst: (bytes) => (bytes + ADDED_TOKENS + (picture === '' ? 0 : PICTURE_TOKENS - picture.length)) * price.write + most * price.output,
    cost: (usage) => {
      const of = (name: string) => usage.get(name) ?? 0;
      return of('input_tokens') * price.input + of('cache_creation_input_tokens') * price.write + of('cache_read_input_tokens') * price.read + of('output_tokens') * price.output;
    },
  }, provider);
  if (!Array.isArray(content) || !content.every((block): block is Block => typeof block === 'object' && block !== null && typeof (block as Block).type === 'string')) throw new Failure('claude shape');
  return { content, stop };
}

/** One turn of Claude. Anything but an answer or the use of a tool is a failure: a refusal, or an answer that was cut. */
export async function askClaude({ system, tools, messages, canUseTools }: { system: string; tools: readonly Tool[]; messages: readonly Message[]; canUseTools: boolean }, provider: Provider): Promise<{ content: Block[]; stop: 'end_turn' | 'tool_use' }> {
  const { content, stop } = await request(TALKS, {
    // Every message begins with the same tools and rules, so from the second request on they cost a tenth.
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    tools: tools.map((tool) => ({ ...tool, strict: true })), tool_choice: { type: canUseTools ? 'auto' : 'none' }, messages,
  }, provider);
  if (stop !== 'end_turn' && stop !== 'tool_use') throw new Failure('claude stopped');
  return { content, stop };
}

/** What came with a shape. The provider keeps to the shape but not to how long each text is, so what comes is still unknown. */
function shaped({ content, stop }: Awaited<ReturnType<typeof request>>): unknown {
  if (stop !== 'end_turn') throw new Failure('claude stopped');
  try { return JSON.parse(String(content.findLast(({ type }) => type === 'text')?.text)); } catch { throw new Failure('claude shape'); }
}
interface Shaped { system: string; content: string; schema: Record<string, unknown> }

/** Something written once, with a shape. */
export async function writeClaude({ system, content, schema }: Shaped, provider: Provider): Promise<unknown> {
  return shaped(await request(WRITES, { config: { format: { type: 'json_schema', schema } }, system, messages: [{ role: 'user', content }] }, provider));
}

/** What it sees in a photo, with a shape, or null if it won't look at it. `photo` is a JPEG in base64. */
export async function lookClaude({ system, content, schema, photo }: Shaped & { photo: string }, provider: Provider): Promise<unknown> {
  // It sees better when the photo goes before the question.
  const blocks = [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo } }, { type: 'text', text: content }];
  const answer = await request(TALKS, { config: { format: { type: 'json_schema', schema } }, system, messages: [{ role: 'user', content: blocks }] }, provider, photo);
  return answer.stop === 'refusal' ? null : shaped(answer);
}
