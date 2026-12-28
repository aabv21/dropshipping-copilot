import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import { stepOf } from './scale.ts';

/** `app.css` gives each kind its color. */
export interface Part { kind: 'product' | 'shipping' | 'fees' | 'ads' | 'other' | 'kept'; label: string; minor: number }

/**
 * Where each peso goes, measured with a ruler and as a list. What the person keeps has the strong color. When nothing was kept,
 * the bar is everything that went out, and the gray stripes below it are the part that what came in didn't pay for.
 */
export function Ruler({ parts }: { parts: readonly Part[] }) {
  const { locale, t } = useI18n();
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  const lost = -Math.min(0, parts.find(({ kind }) => kind === 'kept')?.minor ?? 0);
  const drawn = parts.filter(({ minor }) => minor > 0);
  const total = drawn.reduce((sum, { minor }) => sum + minor, 0);
  const step = stepOf(total);
  return (
    <>
      {total > 0 && <div aria-hidden="true">
        <div className="tape">
          {drawn.map(({ kind, label, minor }) => <span key={kind} data-part={kind} style={{ flex: `${String(minor)} 0 0` }}><b>{label}</b></span>)}
        </div>
        <div className="marks" style={{ backgroundSize: `${String((step / total) * 100)}% 100%` }} />
        {lost > 0 && <div className="loss" data-part="lost" style={{ marginInlineStart: `${String((1 - lost / total) * 100)}%` }} />}
      </div>}
      {total > 0 && <p className="muted small">{t('ruler.mark', { amount: pesos(step) })}</p>}
      <dl className="legend">
        {parts.map(({ kind, label, minor }) => (
          <div key={kind}>
            <dt><span className="sw" data-part={minor < 0 ? 'lost' : kind} />{label}</dt>
            <dd className="num">{pesos(kind === 'kept' ? Math.abs(minor) : minor)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** A value against the most it should be: a black mark, whatever color the person picked. */
export function LimitBar({ value, limit, label }: { value: number; limit: number; label: string }) {
  const full = Math.max(value, limit);
  const at = (amount: number) => `${String((amount / full) * 100)}%`;
  return (
    <div className="ruler">
      <div className="limited" aria-hidden="true">{value > 0 && <span style={{ width: at(value) }} />}</div>
      <span className={`limit ${limit / full > .5 ? 'end' : ''}`} style={{ left: at(limit) }}><b className="num">{label}</b></span>
    </div>
  );
}
