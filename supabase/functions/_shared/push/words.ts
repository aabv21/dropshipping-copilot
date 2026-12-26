import type { Locale } from '../locale.ts';
import { formatMoney } from '../money.ts';
import type { PushRow } from './send.ts';

/** What the service worker of the app receives. One with the same `tag` takes the place of the one before. */
export interface Message { title: string; body: string; url: string; tag: string }

// The words of the phone are here and not in the app's catalogs: the server writes them, in the language of the profile.
const WORDS = {
  es: {
    near: 'Una prueba está cerca de su límite', nearNamed: (name: string) => `${name}: cerca de su límite`,
    over: 'Una prueba llegó a su límite', overNamed: (name: string) => `${name}: llegó a su límite`,
    decide: 'Ábrela para decidir si sigues o paras.', stop: 'Ábrela y apaga los anuncios.',
    so: (spent: string, limit: string, over: boolean) => `${spent} de ${limit}. ${over ? 'Es hora de apagar los anuncios.' : 'Decide si sigues o paras.'}`,
    guess: '¿Cuánto llevas gastado?', guessNamed: (name: string) => `${name}: ¿cuánto llevas gastado?`,
    guessNear: 'Hay días de una prueba sin anotar, y puede estar cerca de su límite.', guessOver: 'Hay días de una prueba sin anotar, y puede que ya llegara a su límite.',
    late: 'Hay pedidos por confirmar', lateMany: (n: number) => (n === 1 ? 'Confirma 1 pedido' : `Confirma ${String(n)} pedidos`), lateWhy: 'Llevan más de 5 días en camino. ¿Llegaron o volvieron?',
    shop: 'Hay ventas de tu tienda sin contar', shopMany: (n: number) => (n === 1 ? '1 venta de tu tienda no está en tus cuentas' : `${String(n)} ventas de tu tienda no están en tus cuentas`), shopWhy: 'Mira qué les falta para que cuenten.',
    silent: 'Revisa la conexión con tu tienda', silentWhy: 'Hace días que no llega un aviso, o llegó con otra clave.',
    done: 'Ya puedes ver cómo salió una prueba', doneNamed: (name: string) => `${name}: ya puedes ver cómo salió`, doneWhy: 'Ábrela para decidir qué sigue.',
    week: 'Ya puedes ver cómo te fue en la semana', weekWhy: 'Mira cuánto te quedó y en qué se fue el resto.',
  },
  en: {
    near: 'A test is close to its limit', nearNamed: (name: string) => `${name}: close to its limit`,
    over: 'A test reached its limit', overNamed: (name: string) => `${name}: reached its limit`,
    decide: 'Open it to decide whether to go on or stop.', stop: 'Open it and turn the ads off.',
    so: (spent: string, limit: string, over: boolean) => `${spent} of ${limit}. ${over ? 'It is time to turn the ads off.' : 'Decide whether to go on or stop.'}`,
    guess: 'How much have you spent?', guessNamed: (name: string) => `${name}: how much have you spent?`,
    guessNear: 'A test has days with nothing written, and may be close to its limit.', guessOver: 'A test has days with nothing written, and may have reached its limit.',
    late: 'Some orders need an answer', lateMany: (n: number) => (n === 1 ? 'Confirm 1 order' : `Confirm ${String(n)} orders`), lateWhy: 'They were sent more than 5 days ago. Did they arrive or come back?',
    shop: 'Some sales from your store aren’t counted', shopMany: (n: number) => (n === 1 ? '1 sale from your store isn’t in your accounts' : `${String(n)} sales from your store aren’t in your accounts`), shopWhy: 'See what they need to count.',
    silent: 'Check the connection with your store', silentWhy: 'No notice has come for days, or one came with another key.',
    done: 'You can see how a test went', doneNamed: (name: string) => `${name}: you can see how it went`, doneWhy: 'Open it to decide what comes next.',
    week: 'You can see how your week went', weekWhy: 'See what you kept and where the rest went.',
  },
} as const;

/** What the phone shows. With no name and no amount, unless the person asked for them. */
export function say({ language, details, kind, product_id, test_id, day, n, guessed, name, spent, loss_limit }: PushRow): Message {
  const locale: Locale = language === 'en' ? 'en' : 'es';
  const words = WORDS[locale];
  const named = details ? name : null;
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  if (kind === 'late') return { title: details && n !== null ? words.lateMany(n) : words.late, body: words.lateWhy, url: '/ledger/orders', tag: 'late' };
  if (kind === 'shop' && n === 0) return { title: words.silent, body: words.silentWhy, url: '/more/shop', tag: 'shop-stopped' };
  if (kind === 'shop') return { title: details && n !== null ? words.shopMany(n) : words.shop, body: words.shopWhy, url: '/ledger/orders', tag: 'shop' };
  if (kind === 'week') return { title: words.week, body: words.weekWhy, url: `/ledger?week=${day}`, tag: 'week' };
  const page = `/radar/${product_id ?? ''}`;
  if (kind === 'done') return { title: named === null ? words.done : words.doneNamed(named), body: words.doneWhy, url: `${page}?test=${test_id ?? ''}`, tag: `done:${test_id ?? ''}` };
  const isOver = n === 100;
  const about = { url: page, tag: `limit:${test_id ?? ''}` };
  if (guessed) return { title: named === null ? words.guess : words.guessNamed(named), body: isOver ? words.guessOver : words.guessNear, ...about };
  if (named === null || spent === null || loss_limit === null) return { title: isOver ? words.over : words.near, body: isOver ? words.stop : words.decide, ...about };
  return { title: isOver ? words.overNamed(named) : words.nearNamed(named), body: words.so(pesos(spent), pesos(loss_limit), isOver), ...about };
}
