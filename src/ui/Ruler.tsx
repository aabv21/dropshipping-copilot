import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';

const PART_COLORS = { product: 'var(--chart1)', shipping: 'var(--chart2)', fees: 'var(--chart3)', ads: 'var(--chart4)', other: 'var(--chart5)', kept: 'var(--text)' } as const;

export interface Part { kind: keyof typeof PART_COLORS; label: string; minor: number }

/**
 * Where each peso goes, as a bar and as a table. What the person keeps has the color of the text. When nothing was kept, the bar is
 * everything that went out, and the red line below it is the part that what came in didn't pay for.
 */
export function Ruler({ parts }: { parts: readonly Part[] }) {
  const { locale } = useI18n();
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  const lost = -Math.min(0, parts.find(({ kind }) => kind === 'kept')?.minor ?? 0);
  const drawn = parts.filter(({ minor }) => minor > 0);
  const total = drawn.reduce((sum, { minor }) => sum + minor, 0);
  return (
    <>
      <div className="track" aria-hidden="true">
        {drawn.map(({ kind, minor }) => <span key={kind} style={{ background: PART_COLORS[kind], flex: `${String(minor)} 0 0` }} />)}
      </div>
      {lost > 0 && <div className="loss" aria-hidden="true" style={{ marginInlineStart: `${String((1 - lost / total) * 100)}%` }} />}
      <table className="parts">
        <tbody>
          {parts.map(({ kind, label, minor }) => (
            <tr key={kind}>
              <th scope="row"><span className="sw" style={{ background: minor < 0 ? 'var(--danger)' : PART_COLORS[kind] }} />{label}</th>
              <td>{kind === 'kept' ? <strong className={minor < 0 ? 'neg' : ''}>{pesos(Math.abs(minor))}</strong> : pesos(minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** A value against the most it should be, which is the only orange thing there is. */
export function LimitBar({ value, limit, label }: { value: number; limit: number; label: string }) {
  const full = Math.max(value, limit);
  const at = (amount: number) => `${String((amount / full) * 100)}%`;
  return (
    <div className="ruler">
      <div className="limited" aria-hidden="true"><span style={{ width: at(value) }} /></div>
      <span className={`limit ${limit / full > .5 ? 'end' : ''}`} style={{ left: at(limit) }}><b className="num">{label}</b></span>
    </div>
  );
}
