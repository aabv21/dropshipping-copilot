import { plain } from '../words.ts';

// It looks for words that Meta refuses or that may deceive a customer. It doesn't understand what it reads, so it is wrong at times: it
// warns, and never stops anyone.

/** `reader` talks about the health, body or beliefs of whoever reads it. `before` is a former price. */
export type Why = 'reader' | 'cure' | 'promise' | 'before' | 'hurry' | 'testimony' | 'brand';
export interface Flag { words: string; at: number; why: Why }

/** Words that stand for many. A star is any ending. */
const SETS = new Map([
  ['@ill', 'insomni*|ansiedad|depresi*|diabet*|artritis|artrosis|migran*|gastritis|reflujo|acne|alergi*|asma*|cancer|varices|celulitis|hipertension|estres|colesterol|dolor*|obesidad|sobrepeso|calvicie|caspa|psoriasis|dermatitis|rosacea|hemorroid*|reuma*|lumbalgia|ciatica|estrenimiento|impotencia|autismo|enfermedad*|infeccion*|ronquid*'],
  ['@being', 'gord*|obes*|calv*|diabetic*|depresiv*|deprimid*|asmatic*|alergic*|enferm*|alcoholic*|celiac*|discapacitad*|autista*|ancian*|viej*|pobre*|endeudad*|desemplead*|embarazad*|solter*|divorciad*|catolic*|cristian*|evangelic*|judi*|musulman*|gay|lesbiana*|bisexual*|trans|negr*|indigena*|venezolan*'],
  ['@the', 'el|la|los|las|tu|tus|su|sus|del'],
  ['@few', 'un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez'],
]);
const BRANDS = ['nike', 'adidas', 'disney', 'marvel', 'apple', 'iphone', 'airpods', 'samsung', 'xiaomi', 'sony', 'playstation', 'xbox', 'nintendo', 'jbl', 'lego', 'barbie', 'pokemon', 'hello kitty', 'mickey ?mouse',
  'star wars', 'harry potter', 'spiderman', 'spider man', 'hot wheels', 'stanley', 'dyson', 'tupperware', 'crocs', 'gucci', 'louis vuitton', 'rolex', 'coca cola'];

/**
 * What is looked for, with no accents: whole words, one after the other. `?` is one that may be missing, `#` a number and `$` an amount of
 * money. Null is a way of saying it that is fine, so what is inside isn't looked at.
 */
const SAID: readonly (readonly [Why | null, readonly string[]])[] = [
  ['reader', ['sufr*|padec* ?de|con @ill', 'tienes|tiene|tienen @ill', 'tu|tus @ill', 'eres|estas ?muy @being', 'tienes|tus ?muchas deudas']],
  ['cure', [
    'cura*|sana|sanan|sanar|elimina*|quita|quitan|quitar|alivia*|calma*|combate*|previene*|trata|tratan|reduce*|acaba* ?con ?@the @ill', 'adios a|al ?@the @ill',
    'milagr*', 'terapeutic*', 'medicinal*', 'curativ*', 'desintoxic*', 'antiinflamatori*',
  ]],
  ['promise', [
    'baja*|pierd* ?hasta # kilo*|kg|libras|tallas', '?resultado* garantizad*', '100 efectiv*|segur*|garantizad*', 'nunca|jamas ?se falla*|dana*|rompe*', 'no falla',
    'el|la|los|las mejor* de|del mundo|mercado|pais|colombia|latinoamerica', 'el|la|los|las mas barat*', 'gana*|ganar* dinero|plata',
  ]],
  ['before', ['antes ?costaba|valia|estaba|era ?a|en|por $', 'antes ?costaba|valia|estaba|era ?a|en|por # mil', '# ?de descuento*', 'descuento*', 'de $ a $', 'mitad de precio', 'rebaj*', 'precio normal|regular|anterior']],
  ['hurry', [
    'solo|solamente|unicamente ?por hoy', 'ultim* ?# unidad*|hora*|dia*|pieza*|cupo*', '?solo quedan ?solo poc*', 'solo quedan #', 'quedan solo #', 'por tiempo limitado', 'oferta limitada|relampago', 'se agotan',
    'se acaba* hoy|pronto|ya|rapido', 'antes de que se acab*|agot*', 'aprovech* hoy|ya|ahora', 'no te quedes sin',
  ]],
  ['testimony', ['mis|nuestros clientes dicen|aman|recomiendan', 'mas de # ?mil clientes|personas|familias|ventas', 'clientes felices|satisfechos|contentos', '5|cinco estrellas', '?@the mas vendid*', 'me encanto', 'lo|la recomiendo']],
  ['brand', BRANDS],
  [null, BRANDS.flatMap((brand) => [`para ?@the ${brand}`, `compatible* con ?@the ${brand}`])],
];

interface Word { said: string; at: number; end: number }
interface Piece { optional: boolean; fits: (word: string) => boolean }

const isNumber = (word: string) => /^\d/.test(word);
const amountOf = (word: string) => Number(word.replace(/[.,]/g, ''));
function piece(written: string): Piece {
  const optional = written.startsWith('?');
  const name = optional ? written.slice(1) : written;
  const options = (SETS.get(name) ?? (name === '#' ? SETS.get('@few') ?? '' : name)).split('|');
  const whole = new Set(options.filter((option) => !option.endsWith('*')));
  const starts = options.filter((option) => option.endsWith('*')).map((option) => option.slice(0, -1));
  return {
    optional,
    fits: name === '$' ? (word) => isNumber(word) && amountOf(word) >= 1_000 : (word) => (name === '#' && isNumber(word)) || whole.has(word) || starts.some((start) => word.startsWith(start)),
  };
}
const PATTERNS = SAID.flatMap(([why, all]) => all.map((written) => ({ why, pieces: written.split(' ').map(piece) })));

/** The words of a text and where each one is, as they were written. */
const wordsOf = (text: string): Word[] => [...text.matchAll(/\d[\d.,]*|[\p{L}\p{M}\p{Cf}]+/gu)].map(({ 0: found, index }) => {
  const word = found.replace(/[.,]+$/, '');
  return { said: plain(word), at: index, end: index + word.length };
});

/** Something a customer would have said, with the name of who said it. */
const QUOTE = /[«“"][^«»“”"]{3,200}[»”"]\s?[,(–—-]\s?\p{Lu}\p{L}+/gu;

/** What to look at again in a text, in the order it appears and once for each place. */
export function review(text: string): Flag[] {
  const flags = [...text.matchAll(QUOTE)].map(({ 0: words, index }): Flag => ({ words, at: index, why: 'testimony' }));
  const isQuoted = ({ at }: Word) => flags.some((flag) => at >= flag.at && at < flag.at + flag.words.length);
  const words = wordsOf(text).filter((word) => !isQuoted(word));
  /** Whether two words are of the same sentence. */
  const joins = words.map(({ at }, index) => index > 0 && !/[.!?;:¡¿\n]/.test(text.slice(words[index - 1]?.end, at)));

  /** Where a pattern that starts here ends, or -1. The longest way, when a word may be missing. */
  const endOf = (pieces: readonly Piece[], from: number, first: number): number => {
    const [next, ...others] = pieces;
    if (next === undefined) return from;
    const word = words[from];
    const taken = word !== undefined && (from === first || joins[from] === true) && next.fits(word.said) ? endOf(others, from + 1, first) : -1;
    return taken < 0 && next.optional ? endOf(others, from, first) : taken;
  };
  for (let index = 0; index < words.length;) {
    let end = -1;
    let why: Why | null = null;
    for (const pattern of PATTERNS) {
      const to = endOf(pattern.pieces, index, index);
      if (to > end) ({ end, why } = { end: to, why: pattern.why });
    }
    const [first, last] = [words[index], words[end - 1]];
    if (why !== null && first !== undefined && last !== undefined) flags.push({ words: text.slice(first.at, last.end), at: first.at, why });
    index = Math.max(end, index + 1);
  }
  return flags.sort((a, b) => a.at - b.at);
}
