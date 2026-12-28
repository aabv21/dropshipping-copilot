import { useI18n } from '../i18n/index.ts';
import { numbersOf } from './numbers.ts';
import type { NumberRow } from './useSales.ts';

const MOST = 12;
/** What isn't there is said with words too, not only by how it looks. */
const NOT_HERE = new Map([['missing', 'shop.row.missing'], ['soon', 'shop.row.soon'], ['no_sale', 'shop.row.no_sale']] as const);
const NOTES = [['soon', 'shop.row.soon.why'], ['no_sale', 'shop.row.no_sale.why']] as const;

/** The orders of the shop by their number. It gives one after another, so a hole in the row is an order that never came. */
export function Tickets({ row }: { row: readonly NumberRow[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  // The last ones, or from the first that is missing.
  const end = Math.max(0, row.length - MOST);
  const hole = row.findIndex(({ state }) => state === 'missing');
  const start = hole === -1 ? end : Math.min(end, Math.max(0, hole - 1));
  const shown = row.slice(start, start + MOST);
  const [first] = shown;
  const last = shown.at(-1);
  if (first === undefined || last === undefined) return null;
  return (
    <>
      <ol className="tickets" aria-label={t('shop.row', { from: `#${first.name}`, to: `#${last.name}` })}>
        {shown.map((one) => {
          const said = NOT_HERE.get(one.state as 'missing');
          return <li key={one.number} className={said !== undefined ? one.state : one === row.at(-1) ? 'new' : undefined}><span>#{one.name}{said !== undefined && <span className="hidden">, {t(said)}</span>}</span></li>;
        })}
      </ol>
      {NOTES.map(([state, why]) => {
        const names = shown.filter((one) => one.state === state).map(({ name }) => name);
        return names.length > 0 && <p key={state} className="muted small">{t(why, { numbers: numbersOf(names, i18n) })}</p>;
      })}
    </>
  );
}
