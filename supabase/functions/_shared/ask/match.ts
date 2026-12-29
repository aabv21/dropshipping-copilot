import type { Locale } from '../locale.ts';
import type { QuestionKey } from './facts.ts';

/** How each question is said: any of the first, with all its words, is that question; any word of the second is only close to it. A dash stands for any ending. */
type Said = Record<QuestionKey, readonly [sure: readonly string[], near: string]>;

const SAID: Record<Locale, Said> = {
  es: {
    month: [['gane', 'ganado', 'ganancia-', 'utilidad-', 'cuanto qued-', 'qued- mes', 'va plata', 'va dinero', 'gast- mas', 'gaste mes', 'gastado mes'], 'gan- perd- gast- dinero plata mes'],
    sold: [['cuanto vendi', 'cuanto vendido', 'cuanta- venta-', 'van venta-', 'mis ventas', 'cuantos pedidos hoy', 'cuantos pedidos ayer', 'cuantos pedidos semana', 'cuantos pedidos mes'], 'vend- venta-'],
    todo: [['que hago', 'que hacer', 'debo hacer', 'que sigue', 'me toca', 'donde empiezo'], 'ahora hoy pendiente- urgente- siguiente'],
    tests: [['van prueba-', 'va prueba-', 'mis pruebas'], 'prueba- anuncio-'],
    budget: [['cuantas prueba-', 'alcanza prueba-', 'cuanto qued- prueba-', 'puedo gastar', 'puedo invertir', 'presupuesto'], 'alcanza prueba- plata'],
    best: [['deja mas', 'producto- da mas', 'mejor producto', 'producto- mas gan-', 'producto- mas vend-', 'mas vende', 'mas vendo'], 'producto- mejor'],
    how: [['como usa app', 'como se usa', 'como funciona', 'usar app', 'ayuda'], 'app usar funciona'],
    ads_per_order: [['publicidad pedido-', 'anuncio- pedido-', 'gast- publicidad', 'gast- anuncio-', 'conseguir pedido-'], 'pedido- publicidad anuncio-'],
    shipping: [['gast- envio-', 'cuesta- envio-', 'cuanto envio-', 'flete-'], 'envio- traer devoluc- pedido-'],
    why: [['por que'], 'razon explica-'],
    change: [['que cambiar', 'que cambio', 'que precio', 'cuanto vendo', 'cuanto vender-'], 'cambiar precio costo bajar subir'],
    most_per_order: [['cuanto puedo pagar', 'puedo gastar pedido-', 'maximo pedido-', 'hasta pagar'], 'maximo pagar pedido-'],
    costs_most: [['mas cuesta', 'mas caro', 'mas pesa', 'gast- mas'], 'cuesta costo- caro gasto-'],
    test_now: [['como va', 'como vamos'], 'prueba-'],
    when_stop: [['cuando parar', 'cuando paro', 'debo parar', 'cuando apag-'], 'parar paro apag-'],
    limit_left: [['qued- limite', 'cuanto qued- limite', 'cuanto limite'], 'limite'],
  },
  en: {
    month: [['much make', 'did make', 'profit', 'earn-', 'kept', 'left month', 'money go', 'money going', 'spend most', 'spent month'], 'make made money month spend spent'],
    sold: [['much sell', 'much sold', 'did sell', 'many sales', 'my sales', 'many orders today', 'many orders yesterday', 'many orders week', 'many orders month'], 'sell sold sales'],
    todo: [['what do', 'should do', 'what next', 'where start'], 'now today next urgent'],
    tests: [['how test- going', 'how test- doing', 'my tests'], 'test- ads'],
    budget: [['how many test-', 'afford', 'can spend', 'can invest', 'budget'], 'test- money'],
    best: [['product- makes most', 'product- leaves most', 'sells most', 'best product'], 'product- best'],
    how: [['how use app', 'how does work', 'use app', 'help'], 'app use'],
    ads_per_order: [['ads order-', 'ads per', 'spend ads', 'advertising order-'], 'order- ads advertising'],
    shipping: [['spend shipping', 'shipping cost-', 'much shipping'], 'shipping delivery returns order-'],
    why: [['why'], 'reason explain'],
    change: [['what change', 'have change', 'what price', 'price sell'], 'change price cost'],
    most_per_order: [['much pay', 'can pay', 'can spend order-', 'maximum order-'], 'pay maximum order-'],
    costs_most: [['costs most', 'most expensive', 'biggest cost-', 'spend most'], 'cost- expensive'],
    test_now: [['how test going', 'how going', 'how doing'], 'test-'],
    when_stop: [['when stop', 'should stop'], 'stop'],
    limit_left: [['left limit', 'much limit'], 'limit'],
  },
};

/** Words of a time that no answer is about: with one of them, a question is only close to it. "May" and "march" are also verbs. */
const OTHER_TIME: Record<Locale, string> = {
  es: 'pasad- anterior- ultim- meses trimestre ano enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
  en: 'last previous months quarter year january february april june july august september october november december',
};
/** And those of a day or a week, for the answers that are about a month or more. */
const SHORT_TIME: Record<Locale, string> = { es: 'hoy ayer dia semana', en: 'today yesterday day week' };
const OVER_LONG: readonly QuestionKey[] = ['month', 'best', 'ads_per_order', 'shipping'];

/** More than this isn't "is it one of these?", it is a list. */
const MAX_NEAR = 3;

const plainOf = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = (text: string) => new Set(plainOf(text).match(/[a-z0-9]+/g));
/** The words that tell a product from another, without their ending: "2 lámparas" is about the "Lámpara". */
export const nameWords = (text: string) => (plainOf(text).match(/[\p{L}\d]{4,}/gu) ?? []).map((word) => word.replace(/e?s?$/, ''));

/** Long enough to look like part of a name. */
const LINKS = ['para', 'sobre', 'entre', 'with', 'from'];

/** The product that a question names, if it is one and only one. A word that any question may have, like "test", isn't a name. */
export function productNamed(text: string, products: readonly { id: string; name: string }[], locale: Locale): string | undefined {
  const asked = Object.values(SAID[locale]).flatMap(([sure, near]) => [...sure, near]).flatMap((said) => said.split(' '));
  const isName = (word: string) => !LINKS.includes(word) && !asked.some((one) => (one.endsWith('-') ? word.startsWith(one.slice(0, -1)) : one.startsWith(word)));
  const said = new Set(nameWords(text).filter(isName));
  const matched = products.map(({ id, name }) => ({ id, words: new Set(nameWords(name).filter((word) => said.has(word))).size })).sort((a, b) => b.words - a.words);
  const [first, second] = matched;
  return first === undefined || first.words === 0 || first.words === second?.words ? undefined : first.id;
}

/** Which question it is, or the ones that look like it. Nothing leaves the device: it only compares words. */
export function matchQuestion(text: string, keys: readonly QuestionKey[], locale: Locale): { sure: QuestionKey } | { near: QuestionKey[] } {
  const words = wordsOf(text);
  const has = (word: string) => (word.endsWith('-') ? [...words].some((said) => said.startsWith(word.slice(0, -1))) : words.has(word));
  /** How many words of its longest match, so that "how much is left of my limit" isn't "how much is left". */
  const matched = (key: QuestionKey) => Math.max(0, ...SAID[locale][key][0].map((said) => said.split(' ')).filter((said) => said.every(has)).map((said) => said.length));
  const longest = Math.max(0, ...keys.map(matched));
  const found = longest === 0 ? [] : keys.filter((key) => matched(key) === longest);
  const [sure, ...others] = found;
  const hasAny = (list: string) => list.split(' ').some(has);
  const isElsewhen = hasAny(OTHER_TIME[locale]) || (sure !== undefined && OVER_LONG.includes(sure) && hasAny(SHORT_TIME[locale]));
  if (sure !== undefined && others.length === 0 && !isElsewhen) return { sure };
  return { near: (found.length > 0 ? found : keys.filter((key) => hasAny(SAID[locale][key][1]))).slice(0, MAX_NEAR) };
}
