import { formatMoney } from '../money.ts';

// The ads are made only of what the person answered, the name, the price, how it is paid and how long it takes: nothing else can be in them.
// They are in Spanish even with the app in English, because the customers are in Colombia.

/** What an ad starts from. */
export type Angle = 'problem' | 'seen' | 'trust';
export interface Answers {
  problem: string; does: string; seen: string; brings: string;
  channel: 'whatsapp' | 'shop'; onDelivery: boolean; arrives: '1-2' | '3-5' | '6-10' | '10+';
}
/** What the person has said so far, as the database keeps it. */
export type SaidSoFar = Pick<Answers, 'problem' | 'does' | 'seen' | 'brings'> & { channel: Answers['channel'] | null; on_delivery: boolean | null; arrives: Answers['arrives'] | null };
export interface Ad { number: 1 | 2 | 3; angle: Angle; text: string; title: string }

/** The most letters of each answer, of an ad and of its title. The table has the same. */
export const ANSWER_MAX = 120;
export const TEXT_MAX = 600;
export const TITLE_MAX = 60;
/** About so many are read before "see more". */
export const FOLD = 125;

const DAYS: Record<Answers['arrives'], string> = { '1-2': 'en 1 a 2 días', '3-5': 'en 3 a 5 días', '6-10': 'en 6 a 10 días', '10+': 'en más de 10 días' };

/** What was typed as a sentence: in one line, with a capital and its ending. An emoji is an ending too, and with no word there is no sentence. */
function sentence(typed: string): string {
  const text = typed.replace(/\s+/g, ' ').trim().replace(/[\s,;:]+$/, '');
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text)) return '';
  const ends = /[.!?…][»”"')]*$/.test(text) || /[\p{Extended_Pictographic}\uFE0F]$/u.test(text);
  const ending = ends ? '' : /¿[^?]*$/.test(text) ? '?' : /¡[^!]*$/.test(text) ? '!' : '.';
  // The first letter may come after a "¿", some quotes or an emoji.
  return `${text.replace(/[\p{L}\p{N}]/u, (first) => first.toLocaleUpperCase('es'))}${ending}`;
}
/** What comes in the box is often typed as a list, and alone it reads as a sentence cut short. */
const boxed = (brings: string) => (/^\s*(?:la|el|l[oa]s|un[oa]?s?|\d+)\s/i.test(brings) && !/\b(?:trae|vienen?|incluyen?)\b/i.test(brings) ? `Trae ${brings.trim().replace(/^\p{L}/u, (first) => first.toLocaleLowerCase('es'))}` : brings);
const join = (...parts: string[]) => parts.map(sentence).filter((part) => part !== '').join(' ');

/** What the ads need, or null while something of it wasn't said. */
export function answersOf({ problem, does, seen, brings, channel, on_delivery: onDelivery, arrives }: SaidSoFar): Answers | null {
  return does === '' || channel === null || onDelivery === null || arrives === null ? null : { problem, does, seen, brings, channel, onDelivery, arrives };
}

/** The start of a text, up to the last word that fits whole. A word longer than that is cut between two letters, never inside an emoji. */
function cut(text: string, most: number): string {
  if (text.length <= most) return text;
  const space = text.slice(0, most + 1).search(/\s\S*$/);
  if (space > 0) return text.slice(0, space).trimEnd();
  let seen = '';
  for (const { segment } of new Intl.Segmenter('es').segment(text)) {
    if (seen.length + segment.length > most) break;
    seen += segment;
  }
  return seen;
}

/** What is read of an ad before "see more". */
export const folded = (text: string): { seen: string; more: boolean } => ({ seen: cut(text, FOLD), more: text.length > FOLD });

/** An amount to paste somewhere else: with a space that anyone could have typed. */
export const pesosToPaste = (minor: number): string => formatMoney({ minor, currency: 'COP' }, 'es').replace(/\s/g, ' ');

/** How it is paid and when it comes, as a customer reads it. */
export const paidAndSent = ({ onDelivery, arrives }: Pick<Answers, 'onDelivery' | 'arrives'>): string => (onDelivery ? `Pagas cuando te llega, ${DAYS[arrives]}` : `Te llega ${DAYS[arrives]}`);

/** The same product told in three ways, always in this order. */
export function adsFrom(answers: Answers, { name, price }: { name: string; price: number | null }): [Ad, Ad, Ad] {
  const { problem, does, seen, brings, onDelivery } = answers;
  const paid = onDelivery ? 'Pagas cuando te llega' : '';
  const called = cut(name.replace(/\s+/g, ' ').trim(), TITLE_MAX);
  const priced = price === null ? called : `${called} por ${pesosToPaste(price)}`;
  const offer = priced.length <= TITLE_MAX ? priced : called;
  return [
    { number: 1, angle: 'problem', text: join(problem, does, paid), title: called },
    { number: 2, angle: 'seen', text: join(seen, does, paid), title: offer },
    { number: 3, angle: 'trust', text: join(paidAndSent(answers), boxed(brings)), title: offer },
  ];
}

/** The scenes of the video: how long, what to show and what to say. Nothing to say when the person left that answer empty. */
export function scenesFrom(answers: Answers): { seconds: number; show: 'close' | 'use' | 'place' | 'box'; say: string }[] {
  const { problem, does, seen, onDelivery } = answers;
  return [
    { seconds: 3, show: 'close', say: sentence(seen) },
    { seconds: 7, show: 'use', say: sentence(does) },
    { seconds: 6, show: 'place', say: sentence(problem) },
    { seconds: 4, show: 'box', say: sentence(onDelivery ? 'Pagas cuando te llega' : paidAndSent(answers)) },
  ];
}
