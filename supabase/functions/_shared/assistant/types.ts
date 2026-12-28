import type { Fact } from '../ask/facts.ts';
import type { EntryType } from '../ledger.ts';
import type { Locale } from '../locale.ts';
import type { NICHES } from '../niches.ts';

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

/** Where a new order can be. One that came back is a change of an order they have. */
export const SALE_STATES = ['placed', 'shipped', 'delivered'] as const;
/** `amount` is for all its units. `placed` is null when they didn't say which day it was ordered, and `since` is the day it got to its state. */
export interface SaleDraft { do: 'sale'; product: string; units: number; amount: number; state: (typeof SALE_STATES)[number]; placed: string | null; since: string }

/** Something the person can accept. Until they do, it is only a card. */
export type Draft =
  | { do: 'entry'; type: (typeof DRAFT_TYPES)[number]; amount: number; day: string; product: string | null }
  | SaleDraft
  | { do: 'open'; page: 'test' | 'budget'; product: string | null };

/** A figure the app worked out, and the product it was asked of. */
export interface Told { fact: Fact; about: string | null }

/** Why there is no answer. */
export interface Unavailable { kind: 'unavailable'; why: 'off' | 'cap' | 'month' | 'today' | 'failed' }

export type Reply =
  /** `text` is empty when what the assistant wrote can't be shown: the figures go alone. */
  | { kind: 'answer'; text: string; facts: Told[]; draft: Draft | null }
  | { kind: 'refused' }
  | Unavailable;

/** How the ads should sound. */
export const TONES = ['close', 'direct', 'funny'] as const;
export const MOST_NOTE = 200;
/** What the app sends to have the ads of a product written. The rest is read from the database, as the person. */
export interface DraftAsked { campaign: string; tone: (typeof TONES)[number]; note: string }
export interface DraftAd { text: string; title: string }
export type DraftReply =
  /** The three, in the order of the app. One that said something the person didn't is null. */
  | { kind: 'drafts'; ads: (DraftAd | null)[] }
  | { kind: 'refused' }
  | Unavailable;

/** The longest photo the app sends, as text: the same that the table takes. */
export const MOST_PHOTO = 120_000;
/** What the app sends to know what product is in a photo. It isn't kept. */
export interface PhotoAsked { photo: string }
/** What a product is called here and in English. `niche` is null when it is of no kind of the app, and `brand` says that one can be seen. */
export interface Named { kind: 'named'; name: string; english: string; niche: (typeof NICHES)[number] | null; brand: boolean }
/** Refused is a photo where no product is clear. */
export type PhotoReply = Named | { kind: 'refused' } | Unavailable;

/** The part of `fetch` this needs. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
