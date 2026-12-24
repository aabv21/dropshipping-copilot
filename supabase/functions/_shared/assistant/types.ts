import type { Fact } from '../ask/facts.ts';
import type { EntryType } from '../ledger.ts';
import type { Locale } from '../locale.ts';

/** How many earlier questions go with a new one, and how long each part can be. */
export const MOST_TURNS = 6;
export const MOST_TEXT = 1_000;
export const MOST_ANSWER = 1_500;

/** What the app sends. Nothing is kept: the talk so far comes with each message. */
export interface Asked {
  text: string;
  turns: { asked: string; answered: string }[];
  /** The page it is asked from, with no identifiers, and the product open there. */
  place: string; product: string | null;
  locale: Locale;
  /** The day where the person is. */
  today: string;
}

/** What it may write in the accounts. A sale is an order, and a refund is written with the order that comes back. */
export const DRAFT_TYPES = ['ad_spend', 'product_cost', 'shipping', 'return_shipping', 'import_cost', 'payment_fee', 'platform_fee', 'tool', 'tax', 'other', 'other_income'] as const satisfies readonly EntryType[];

/** Something the person can accept. Until they do, it is only a card. */
export type Draft =
  | { do: 'entry'; type: (typeof DRAFT_TYPES)[number]; amount: number; day: string; product: string | null }
  | { do: 'open'; page: 'test' | 'budget'; product: string | null };

/** A figure the app worked out, and the product it was asked of. */
export interface Told { fact: Fact; about: string | null }

export type Reply =
  /** `text` is empty when what the assistant wrote can't be shown: the figures go alone. */
  | { kind: 'answer'; text: string; facts: Told[]; draft: Draft | null }
  | { kind: 'refused' }
  | { kind: 'unavailable'; why: 'off' | 'cap' | 'month' | 'today' | 'failed' };

/** The part of `fetch` this needs. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
