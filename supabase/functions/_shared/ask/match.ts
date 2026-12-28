import type { Locale } from '../locale.ts';
import type { QuestionKey } from './facts.ts';

/** How each question is said: any of the first, with all its words, is that question; any word of the second is only close to it. A dash stands for any ending. */
type Said = Record<QuestionKey, readonly [sure: readonly string[], near: string]>;

const SAID: Record<Locale, Said> = {
  es: {
    month: [['gane', 'ganado', 'ganancia-', 'utilidad-', 'cuanto qued-', 'qued- mes'], 'gan- perd- dinero plata mes ventas vendi'],
    todo: [['que hago', 'que hacer', 'debo hacer', 'que sigue', 'me toca', 'donde empiezo'], 'ahora hoy pendiente- urgente- siguiente'],
    tests: [['van prueba-', 'mis pruebas'], 'prueba- anuncio-'],
    budget: [['cuantas prueba-', 'alcanza prueba-', 'cuanto qued- prueba-', 'presupuesto'], 'alcanza prueba- plata'],
    best: [['producto- deja mas', 'mejor producto', 'producto- mas gan-', 'producto- mas vend-'], 'producto- mejor'],
    how: [['como usa app', 'como se usa', 'como funciona', 'usar app', 'ayuda'], 'app usar funciona'],
    ads_per_order: [['publicidad pedido-', 'anuncio- pedido-', 'gasto publicidad', 'gasto anuncio-', 'conseguir pedido-'], 'pedido- publicidad anuncio-'],
    shipping: [['gasto envio-', 'cuesta- envio-', 'cuanto envio-', 'flete-'], 'envio- traer devoluc- pedido-'],
    why: [['por que'], 'razon explica-'],
    change: [['que cambiar', 'que cambio', 'que precio', 'cuanto vend-'], 'cambiar precio costo bajar subir'],
    most_per_order: [['cuanto puedo pagar', 'maximo pedido-', 'hasta pagar'], 'maximo pagar pedido-'],
    costs_most: [['mas cuesta', 'mas caro', 'mas pesa'], 'cuesta costo- caro gasto-'],
    test_now: [['como va', 'como vamos'], 'prueba-'],
    when_stop: [['cuando parar', 'cuando paro', 'debo parar', 'cuando apag-'], 'parar paro apag-'],
    limit_left: [['qued- limite', 'cuanto qued- limite', 'cuanto limite'], 'limite'],
  },
  en: {
    month: [['much make', 'did make', 'profit', 'earn-', 'kept', 'left month'], 'make made money month sales'],
    todo: [['what do', 'should do', 'what next', 'where start'], 'now today next urgent'],
    tests: [['how test- going', 'how test- doing', 'my tests'], 'test- ads'],
    budget: [['how many test-', 'afford', 'budget'], 'test- money'],
    best: [['product- makes most', 'product- leaves most', 'product- sells most', 'best product'], 'product- best'],
    how: [['how use app', 'how does work', 'use app', 'help'], 'app use'],
    ads_per_order: [['ads order-', 'ads per', 'spend ads', 'advertising order-'], 'order- ads advertising'],
    shipping: [['spend shipping', 'shipping cost-', 'much shipping'], 'shipping delivery returns order-'],
    why: [['why'], 'reason explain'],
    change: [['what change', 'have change', 'what price', 'price sell'], 'change price cost'],
    most_per_order: [['much pay', 'can pay', 'maximum order-'], 'pay maximum order-'],
    costs_most: [['costs most', 'most expensive', 'biggest cost-'], 'cost- expensive'],
    test_now: [['how test going', 'how going', 'how doing'], 'test-'],
    when_stop: [['when stop', 'should stop'], 'stop'],
    limit_left: [['left limit', 'much limit'], 'limit'],
  },
};

/** More than this isn't "is it one of these?", it is a list. */
const MAX_NEAR = 3;

const wordsOf = (text: string) => new Set(text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g));

/** Which question it is, or the ones that look like it. Nothing leaves the device: it only compares words. */
export function matchQuestion(text: string, keys: readonly QuestionKey[], locale: Locale): { sure: QuestionKey } | { near: QuestionKey[] } {
  const words = wordsOf(text);
  const has = (word: string) => (word.endsWith('-') ? [...words].some((said) => said.startsWith(word.slice(0, -1))) : words.has(word));
  /** How many words of its longest match, so that "how much is left of my limit" isn't "how much is left". */
  const matched = (key: QuestionKey) => Math.max(0, ...SAID[locale][key][0].map((said) => said.split(' ')).filter((said) => said.every(has)).map((said) => said.length));
  const longest = Math.max(0, ...keys.map(matched));
  const found = longest === 0 ? [] : keys.filter((key) => matched(key) === longest);
  const [sure, ...others] = found;
  if (sure !== undefined && others.length === 0) return { sure };
  return { near: (found.length > 0 ? found : keys.filter((key) => SAID[locale][key][1].split(' ').some(has))).slice(0, MAX_NEAR) };
}
