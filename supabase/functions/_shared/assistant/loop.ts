import { isFit } from './check.ts';
import { askClaude, type Block, type Message } from './claude.ts';
import { instructions, messageOf } from './instructions.ts';
import { judgeTopic } from './jev.ts';
import { Failure, type Provider } from './meter.ts';
import type { Business } from './read.ts';
import { toolbox, TOOLS } from './tools.ts';
import type { Asked, Reply } from './types.ts';

export interface Keys { jev: string; claude: string }

/** Requests to Claude for one message. In the last one it can only answer. */
const MOST_ROUNDS = 4;
/** Tools it can use at once. */
const MOST_USES = 8;

/** The app shows plain text. */
const undressed = (text: string) => text.replace(/[*#`]/g, '').trim();

/** The answer to a message. It throws when there is none: a provider that fails, or words that can't be shown with no figures to show instead. */
export async function replyTo(asked: Asked, read: () => Promise<Business>, keys: Keys, provider: Omit<Provider, 'key'>): Promise<Reply> {
  // At the same time, because someone is waiting. What was read goes nowhere if the topic is refused.
  const [topic, business] = await Promise.all([judgeTopic(asked, { ...provider, key: keys.jev }), read()]);
  if (topic === 'refuse') return { kind: 'refused' };

  const system = instructions(asked.locale);
  const box = toolbox(business, asked);
  const finish = (content: readonly Block[]): Reply => {
    const text = undressed(content.flatMap((block) => (block.type === 'text' && typeof block.text === 'string' ? [block.text] : [])).join(''));
    const canShow = isFit(text, { given: box.given(), names: box.names, said: box.said, locale: asked.locale }, system);
    if (!canShow && box.facts().length === 0 && box.draft() === null) throw new Failure('unfit');
    return { kind: 'answer', text: canShow ? text : '', facts: [...box.facts()], draft: box.draft() };
  };

  const messages: Message[] = [{ role: 'user', content: messageOf(box.context, asked.text) }];
  for (let round = 1; round <= MOST_ROUNDS; round += 1) {
    const { content, stop } = await askClaude({ system, tools: TOOLS, messages, canUseTools: round < MOST_ROUNDS }, { ...provider, key: keys.claude });
    if (stop === 'end_turn') return finish(content);
    const results = content.filter(({ type }) => type === 'tool_use').map(({ id, name, input }, index) =>
      ({ type: 'tool_result', tool_use_id: id, ...(index < MOST_USES ? box.use(String(name), input) : { content: 'Too many at once.', is_error: true }) }));
    if (box.isRefused()) return { kind: 'refused' };
    // Whole and unchanged, with what it thought: the provider checks it.
    messages.push({ role: 'assistant', content }, { role: 'user', content: results });
  }
  throw new Failure('too many rounds');
}
