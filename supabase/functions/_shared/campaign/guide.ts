import { daysBetween, moveDay } from '../days.ts';
import { type Ad, type Answers, paidAndSent, pesosToPaste } from './write.ts';

// What a person has to write in Meta to publish the ads by hand. The names of what is picked there are in the catalogs: Meta changes them.

/** The number of each ad is in its name, for the file of Meta, and in the first message of the customer, for the order. */
export const adName = (product: string, number: number) => `${oneLine(product)}, anuncio ${String(number)}`;
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export interface Guide {
  /** With WhatsApp the ads look for people who write; with a shop, for people who buy. */
  goal: 'chats' | 'sales';
  campaign: string;
  /** The limit of the test, for the whole of it: Meta doesn't charge more than a total. */
  total: number;
  starts: string; ends: string;
  ads: { number: Ad['number']; name: string; text: string; title: string; first: string | null }[];
  /** What to answer to whoever writes. */
  reply: string | null;
}

export function guideFrom({ product: { name, price }, answers, ads, limit, daily, tests, starts }: {
  product: { name: string; price: number | null }; answers: Answers; ads: readonly Pick<Ad, 'number' | 'text' | 'title'>[]; limit: number; daily: number; /** Of this product, before this one. */ tests: number; starts: string;
}): Guide {
  const isChat = answers.channel === 'whatsapp';
  const said = [...(price === null ? [] : [`Cuesta ${pesosToPaste(price)}`]), paidAndSent(answers), 'Para enviártelo necesito tu nombre, tu dirección y tu ciudad'];
  return {
    goal: isChat ? 'chats' : 'sales',
    campaign: `${oneLine(name)}, prueba ${String(tests + 1)}`,
    total: limit, starts, ends: moveDay(starts, Math.max(1, Math.floor(limit / daily)) - 1),
    ads: ads.map(({ number, text, title }) => ({ number, name: adName(name, number), text, title, first: isChat ? `Hola, me interesa: ${oneLine(name)} (anuncio ${String(number)})` : null })),
    reply: isChat ? `¡Hola! ${said.join('. ')}.` : null,
  };
}

/** In TikTok each video is promoted, and paid for, by itself. `each` is for all its days, and `daily` the same when it is asked for by the day: among all of them they never go over the limit. */
export function promotionsFrom({ total, starts, ends, ads }: Pick<Guide, 'total' | 'starts' | 'ends' | 'ads'>): { each: number; days: number; daily: number } {
  const days = daysBetween(starts, ends) + 1;
  const each = Math.floor(total / ads.length);
  return { each, days, daily: Math.floor(each / days) };
}

/** The price that an ad says, when it isn't the one of today. If that one is there too, the other is of something else. */
export function otherPrice(text: string, price: number | null): number | null {
  if (price === null) return null;
  const said = [...text.matchAll(/\$\s?(\d[\d.,]*)|(\d[\d.,]*) pesos/g)].map(([, before, after]) => Number((before ?? after ?? '').replace(/[.,]/g, '')));
  return said.includes(price) ? null : said[0] ?? null;
}
