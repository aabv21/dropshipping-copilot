import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';

export const PART_COLORS = { product: 'var(--chart1)', shipping: 'var(--chart2)', fees: 'var(--chart3)', ads: 'var(--chart4)', kept: 'var(--text)' } as const;

export interface Part { kind: keyof typeof PART_COLORS; label: string; minor: number }

/** Where each peso goes, as a bar and as a table. What the person keeps has the color of the text. */
export function Ruler({ parts }: { parts: readonly Part[] }) {
  const { locale } = useI18n();
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  return (
    <>
      <div className="track" aria-hidden="true">
        {parts.map(({ kind, minor }) => <span key={kind} style={{ background: PART_COLORS[kind], flex: `${String(minor)} 0 0` }} />)}
      </div>
      <table className="parts">
        <tbody>
          {parts.map(({ kind, label, minor }) => (
            <tr key={kind}>
              <th scope="row"><span className="sw" style={{ background: PART_COLORS[kind] }} />{label}</th>
              <td>{kind === 'kept' ? <strong>{pesos(minor)}</strong> : pesos(minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
