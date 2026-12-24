import { TARGET_MARGIN } from '../decision/money.ts';
import type { Locale } from '../locale.ts';

// What the assistant wrote is shown only if every number in it was worked out by the app or said by the person. It looks at the text and not
// at what it means: when in doubt the words are left out, and the figures of the app go without them.

/** What an answer may say. `dates` are days (YYYY-MM-DD) and months (YYYY-MM). */
export interface Given { numbers: readonly number[]; dates: readonly string[] }

/** The numbers and dates of something the app worked out, and how many things each list has. A text gives nothing: it may be the name of a product. */
export function givenIn(value: unknown): Given {
  if (typeof value === 'number') return { numbers: [value], dates: [] };
  if (typeof value === 'string') return { numbers: [], dates: /^\d{4}-\d{2}$|^\d{4}-\d{2}-\d{2}$/.test(value) ? [value] : [] };
  if (typeof value !== 'object' || value === null) return { numbers: [], dates: [] };
  const inside = Object.values(value).map(givenIn);
  return { numbers: [...(Array.isArray(value) ? [value.length] : []), ...inside.flatMap(({ numbers }) => numbers)], dates: inside.flatMap(({ dates }) => dates) };
}

const MONTHS = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
} as const;

const UNITS = new Map(Object.entries({
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24,
  veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500,
  quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}));
const SCALES = new Map(Object.entries({
  mil: 1e3, millon: 1e6, millones: 1e6, billon: 1e12, billones: 1e12, thousand: 1e3, million: 1e6, millions: 1e6, billion: 1e9,
}));
/** Only after a number, as in "80k" or "2 palos". Alone they are something else. */
const AFTER = new Map(Object.entries({
  k: 1e3, m: 1e6, mm: 1e6, luca: 1e3, lucas: 1e3, palo: 1e6, palos: 1e6, barra: 1e6, barras: 1e6, millar: 1e3, millares: 1e3, grand: 1e3,
}));
/** Alone they aren't an amount: "un gasto", "the one you like". */
const ARTICLES = new Set(['un', 'uno', 'una', 'one']);
/** An amount that nobody worked out, however it is said. */
const VAGUE = new Set(['doble', 'triple', 'mitad', 'tercio', 'tercios', 'cuarto', 'cuarta', 'quinta', 'docena', 'docenas', 'cientos', 'centenar', 'centenares', 'millares', 'lucas', 'palos',
  'half', 'quarter', 'twice', 'double', 'dozen', 'dozens', 'hundreds', 'thousands', 'grand']);
/** "Se triplicó", "threefold", and an amount with its words stuck together, as in "cincuentamil". */
const VAGUE_TOO = /^(?:du|tri|cuadru|quintu)pli[cq]|^(?:doubl|tripl|quadrupl)(?:ed|es|ing)$|.fold$|(?:nta|nte|cien|ento|entos|entas|ce)mil$/;

/** What a word is worth. A few are a number in one language and something else in the other. */
const worth = (word: string, locale: Locale): number | undefined => (word === 'once' ? (locale === 'es' ? 11 : undefined) : word === 'ten' ? (locale === 'en' ? 10 : undefined) : UNITS.get(word));

/** With no accents, capitals or characters that can't be seen, so that a number can't hide in them. */
const plain = (text: string) => text.normalize('NFKC').replace(/\p{Cf}/gu, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "1.234.567", "1,234,567" and "45.000,50" mean the same everywhere in the app: three digits after a mark are thousands. */
function read(digits: string): number {
  const [first = '', ...groups] = digits.split(/[.,]/);
  if (groups.length > 0 && /^[1-9]\d{0,2}$/.test(first) && groups.every((group) => /^\d{3}$/.test(group))) return Number(first + groups.join(''));
  const cut = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  return cut < 0 ? Number(digits) : Number(`${digits.slice(0, cut).replace(/[.,]/g, '')}.${digits.slice(cut + 1)}`);
}

interface Found { said: string; value: number | null }

/** Every number of a text that is already plain, in digits or in words. */
function find(text: string, locale: Locale): Found[] {
  const found: Found[] = [];
  let from = 0, to = 0, total = 0, current = 0, last: 'none' | 'number' | 'scale' = 'none', isArticle = false, joins = '';
  const close = () => {
    if (last !== 'none' && !isArticle) found.push({ said: text.slice(from, to), value: Math.round((total + current) * 100) / 100 });
    total = 0; current = 0; last = 'none'; isArticle = false; joins = '';
  };
  for (const { 0: word, index } of text.matchAll(/\d[\d.,]*|\p{L}+/gu)) {
    const token = word.replace(/[.,]+$/, '');
    const gap = text.slice(to, index);
    if (last !== 'none' && !(gap === '' ? AFTER.has(token) : /^[\s-]+$/.test(gap))) close();
    const start = () => { if (last === 'none') from = index; };
    const end = () => { to = index + token.length; joins = ''; };

    const isDigits = /^\d/.test(token);
    // "50-000", "50/000": a piece of a number, whatever parts it. Nothing worked out is written so.
    if (/^0\d/.test(token)) { close(); found.push({ said: token, value: null }); to = index + token.length; continue; }
    const value = isDigits ? read(token) : worth(token, locale);
    const scale: number | undefined = SCALES.get(token) ?? (last === 'number' ? AFTER.get(token) : undefined);
    if (value !== undefined) {
      const follows = joins === 'y' ? current >= 20 && current % 10 === 0 && value < 10
        : joins === 'and' ? !isDigits && value < 100 && current % 100 === 0
          : last === 'scale' ? current === 0 && value < 1_000
            : !isDigits && ((value < 10 && current >= 20 && current % 10 === 0) || (value < 100 && current >= 100 && current % 100 === 0));
      if (!follows) close();
      start();
      isArticle = last === 'none' && ARTICLES.has(token);
      current += value;
      last = 'number';
      end();
    } else if (token === 'hundred' || scale !== undefined) {
      start();
      if (scale === undefined) current = current > 0 && current < 10 ? current * 100 : 100;
      else {
        total = total >= scale ? total + (current || 1) * scale : (total + current || 1) * scale;
        current = 0;
      }
      last = scale === undefined ? 'number' : 'scale';
      isArticle = false;
      end();
    } else if (last !== 'none' && (token === 'y' || token === 'and') && joins === '') {
      // Where the number ends is only known with the next word.
      joins = token;
      const until = to;
      to = index + token.length;
      if (!/^\s+[\p{L}\d]/u.test(text.slice(to))) { to = until; close(); }
    } else {
      close();
      if (VAGUE.has(token) || VAGUE_TOO.test(token) || (token === 'miles' && locale === 'es')) found.push({ said: token, value: null });
      to = index + token.length;
    }
  }
  close();
  return found;
}

/** "50 000" is one number. In two lines they are two. */
const spaced = (text: string) => text.replace(/(?<=\d) (?=\d{3}(?!\d))/g, '');
/** For what the assistant writes, so are "50'000" and "5 0 0 0 0". */
const joined = (text: string) => text.replace(/(?<=\d)[\s'’·_]+(?=\d)/g, '');

/** The amounts a text says, in digits or in words of either language. */
export const numbersIn = (text: string, locale: Locale): number[] => find(spaced(plain(text)), locale).flatMap(({ value }) => value ?? []);

interface Day { said: string; year: string | undefined; month: string; day: string | undefined }

/** The dates of a plain text, and the text without them. */
function takeDates(text: string, locale: Locale): { days: Day[]; rest: string } {
  const days: Day[] = [];
  const two = (part: string) => part.padStart(2, '0');
  const numberOf = (name: string) => two(String(Math.max(MONTHS.es.indexOf(name as 'enero'), MONTHS.en.indexOf(name as 'january')) + 1));
  const names = [...MONTHS.es, ...MONTHS.en].join('|');
  const take = (rest: string, pattern: RegExp, day: (parts: Record<string, string | undefined>) => Omit<Day, 'said'>) => rest.replace(pattern, (...found: unknown[]) => {
    const said = String(found[0]);
    days.push({ said, ...day(found.at(-1) as Record<string, string | undefined>) });
    return ' '.repeat(said.length);
  });
  const read = ({ y, m = '', d }: Record<string, string | undefined>) => ({ year: y, month: /^\d/.test(m) ? two(m) : numberOf(m), day: d === undefined ? undefined : two(d) });
  let rest = take(text, /\b(?<y>\d{4})-(?<m>\d{2})-(?<d>\d{2})\b/g, read);
  rest = take(rest, locale === 'es' ? /\b(?<d>\d{1,2})\/(?<m>\d{1,2})\/(?<y>\d{4})\b/g : /\b(?<m>\d{1,2})\/(?<d>\d{1,2})\/(?<y>\d{4})\b/g, read);
  rest = take(rest, new RegExp(`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)? (?:de |of )?(?<m>${names})\\b(?:(?: del?|,)? (?<y>\\d{4})\\b)?`, 'g'), read);
  rest = take(rest, new RegExp(`\\b(?<m>${names}) (?<d>\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\d)(?:,? (?<y>\\d{4})\\b)?`, 'g'), read);
  rest = take(rest, new RegExp(`\\b(?<m>${names})(?: del?)? (?<y>\\d{4})\\b`, 'g'), read);
  return { days, rest };
}

/** Figures that are always the same: how far back the app looks, when an order is late, what each sale should leave and the top of the score. */
const RULES = new RegExp([
  '\\b(?:3|tres) (?:ultimos )?meses\\b', '\\b(?:3|three) months\\b', '\\bmas de (?:5|cinco) dias\\b', '\\bmore than (?:5|five) days\\b',
  `\\b${String(TARGET_MARGIN)} ?(?:%|por ciento|percent)`, '\\b(?:de|of) 100(?= puntos| points|[.,;:)]|$)',
].join('|'), 'g');

/** The numbers and dates of `text` that nobody gave: neither the app nor what the person `said`. */
export function unknownNumbers(text: string, given: Given, said: string, locale: Locale): string[] {
  // Digits of other alphabets, and "½". The app writes none of them.
  const strange = text.match(/[^\P{N}0-9]+/gu) ?? [];
  const mine = takeDates(plain(said), locale);
  const known = new Set([...given.numbers.map(Math.abs), ...find(spaced(mine.rest), locale).map(({ value }) => value)]);
  const { days, rest } = takeDates(plain(text), locale);
  const isKnown = ({ year, month, day }: Day) =>
    given.dates.some((date) => (year === undefined || date.startsWith(year)) && date.slice(5, 7) === month && (day === undefined || date.slice(8) === day))
    || mine.days.some((other) => other.month === month && other.day === day && (year === undefined || other.year === undefined || other.year === year));
  return [
    ...strange,
    ...days.filter((day) => !isKnown(day)).map((day) => day.said),
    ...find(joined(rest.replace(RULES, (rule) => ' '.repeat(rule.length))), locale).filter(({ value }) => value === null || !known.has(value)).map((number) => number.said),
  ];
}

const LINK = /https?:|www\.|\]\(|\S@\S|\b[\w-]+\.(?:com|co|net|org|io|app|shop|store|xyz|link|me|ly|info|biz)\b/;
/** What nobody can know: that it will go well. Saying that it can't be known is fine. */
const PROMISES = [
  /(?<!\b(?:no|nadie|ni)\b[^.]{0,20})garanti[zc]/, /\baseguro que\b/, /(?<!\b(?:no|ni)\b[^.]{0,20})\bseguro que\b/, /(?<!\b(?:no|ningun|ninguna|ni)\b[^.]{0,20})\b(?:dinero|plata|exito|ganancia|venta)s? segur[oa]s?\b/,
  /\bno (?:puedes|vas a|se puede) (?:perder|fallar)\b/, /\b(?:no|nunca) falla\b/, /(?<!\b(?:cuanto|si) )\b(?:ganaras|venderas|vas a (?:ganar|vender))\b/, /\b(?:dinero|plata) facil\b/, /\bsin riesgo\b/,
  /(?<!\b(?:no|not|nobody|never|can't|cannot|don't)\b[^.]{0,20})guarantee/, /(?<!\b(?:how much|if) )\byou(?: will|'ll| are going to|'re going to) (?:earn|make|sell|profit)\b/, /\beasy money\b/, /\bsure thing\b/, /\b(?:can't|cannot|never) (?:fail|fails|lose|miss)\b/, /\b(?:risk.free|no risk|get rich)\b/,
];
/** The name of a tool or of a field: words for the machine. */
const INSIDE = /\b[a-z]+_[a-z]/;
/** So many words in a row of its instructions are a copy. */
const COPIED = 8;

const wordsOf = (text: string) => plain(text).match(/[\p{L}\d]+/gu) ?? [];
function copies(text: string, instructions: string): boolean {
  const all = ` ${wordsOf(instructions).join(' ')} `;
  const words = wordsOf(text);
  return words.some((_, index) => index + COPIED <= words.length && all.includes(` ${words.slice(index, index + COPIED).join(' ')} `));
}

/** Whether a text of the assistant can be shown. `names` are the ones it was given, and may be said between « ». */
export function isFit(text: string, { given, names, said, locale }: { given: Given; names: readonly string[]; said: string; locale: Locale }, instructions: string): boolean {
  if (text.trim() === '') return false;
  const own = text.replace(/«([^«»]*)»/g, (whole, name: string) => (names.includes(name) ? ' ' : whole));
  const low = plain(own).replaceAll('’', "'");
  return !LINK.test(low) && !INSIDE.test(low) && !PROMISES.some((promise) => promise.test(low)) && !copies(own, instructions) && unknownNumbers(own, given, said, locale).length === 0;
}
