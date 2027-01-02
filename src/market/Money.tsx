import { Link } from 'react-router';

import { latest } from '../../supabase/functions/_shared/decision/facts.ts';
import { AD_SHARE, adsNeeded, type Lines, minPrice, perSale, TARGET_MARGIN } from '../../supabase/functions/_shared/decision/money.ts';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { type I18n, useI18n } from '../i18n/index.ts';
import { LimitBar, type Part, Ruler } from '../ui/Ruler.tsx';
import type { Check } from './useChecks.ts';
import type { Own } from './useOwnFigures.ts';
import { pesos } from './words.ts';

/** An example of a cheap product, to say from what price to look with the person's own shipping. */
const CHEAP = 10_000;

/** 70 is said "7 of every 10", and 83 "83 of every 100". */
export const outOf = (percent: number, { t }: I18n) => t('arrive.of', percent % 10 === 0 ? { n: percent / 10, of: 10 } : { n: percent, of: 100 });

const partsOf = (lines: Lines, ads: number | undefined, { t }: I18n): Part[] =>
  Object.entries(perSale(lines, ads)).map(([kind, minor]) => ({ kind: kind as Part['kind'], label: t(kind === 'kept' && minor < 0 ? 'part.lost' : `part.${kind as Part['kind']}`), minor }));

type Moneyed = Extract<Verdict, { key: 'test' } | { key: 'promising' } | { why: 'money' } | { why: 'loses' }>;
/** Whether the answer comes from what the product costs and sells for. */
export const isMoney = (verdict: Verdict): verdict is Moneyed =>
  verdict.key === 'test' || verdict.key === 'promising' || (verdict.key === 'wait' && verdict.why === 'money') || (verdict.key === 'discard' && verdict.why === 'loses');

/** What was taken for granted, so nobody takes it for a fact. `each` is what the ads of a delivered sale add up to, beside a bar that shows it. */
function Supposed({ arrives, own, ads = false, each }: { arrives: number; own: Own; ads?: boolean; each?: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <p className="muted small">
      {t(own.arrives === null ? 'arrive.guess' : 'arrive.own', { n: outOf(arrives, i18n) })}
      {ads && ` ${own.ads === null ? t('money.ads.guess', { n: AD_SHARE }) : t('money.ads.own')}`}
      {each !== undefined && arrives < 100 && ` ${t('money.ads.each', { amount: pesos(each, i18n) })}`}
    </p>
  );
}

/** What the numbers say. The panel where they are typed shows the same, as they change. */
export function MoneySaid({ check, verdict, own }: { check: Check; verdict: Moneyed; own: Own }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = (minor: number) => pesos(minor, i18n);

  if (verdict.key === 'promising') {
    if (verdict.maxCost === null) return <p>{t('money.none')}</p>;
    return (
      <>
        <p>{t('money.upto')}</p>
        <p className="figure num">{money(verdict.maxCost)}</p>
        <Supposed arrives={own.arrives ?? check.costs.arrives ?? 100} own={own} ads />
      </>
    );
  }

  const { lines } = verdict;
  if (verdict.key === 'test') {
    const { ads, kept } = perSale(lines);
    return (
      <>
        <p>{t('money.kept')}</p>
        <p className="figure num">{money(kept)}</p>
        <p>{t('money.kept.if', { amount: money(ads) })}</p>
        <Ruler parts={partsOf(lines, undefined, i18n)} />
        <p className="muted">{t('money.order', { amount: money(verdict.adRoom) })}{own.ads !== null && ` ${t('money.order.now', { amount: money(own.ads) })}`}</p>
        <Supposed arrives={lines.arrives} own={own} />
      </>
    );
  }

  if (verdict.key === 'discard') {
    const { product, shipping, fees, kept } = perSale(lines, 0);
    const next = minPrice({ ...lines, cost: CHEAP }, own.ads);
    return (
      <>
        <table className="parts">
          <tbody>
            <tr><th scope="row">{t('money.best')}</th><td className="num">{money(lines.price)}</td></tr>
            {check.costs.cost !== null && <tr><th scope="row">{t('part.product')}</th><td className="num">{money(-product)}</td></tr>}
            <tr><th scope="row">{t('part.shipping')}</th><td className="num">{money(-shipping)}</td></tr>
            <tr><th scope="row">{t('part.fees')}</th><td className="num">{money(-fees)}</td></tr>
            <tr><th scope="row"><strong>{t('money.lose')}</strong></th><td className="num"><strong>{money(-kept)}</strong></td></tr>
          </tbody>
        </table>
        <Supposed arrives={lines.arrives} own={own} />
        {next !== null && <p className="aside">{t('money.next', { price: money(next), cost: money(CHEAP) })}</p>}
      </>
    );
  }

  const { maxCost, minPrice: from } = verdict;
  const { high = null } = latest(check.observations, dayOf(new Date())).offers_here ?? {};
  const what = maxCost === null ? (from === null ? 'money.never' : 'money.price') : from === null ? 'money.cost.only' : 'money.either';
  const { ads, kept } = perSale(lines, adsNeeded(lines.price, own.ads));
  return (
    <>
      <p>{t(what, { now: money(lines.price), cost: money(maxCost ?? 0), price: money(from ?? 0) })}</p>
      {maxCost !== null && <LimitBar value={lines.cost} limit={maxCost} label={t('money.pay', { amount: money(maxCost) })} />}
      {from !== null && high !== null && <p className="muted">{t(from <= high ? 'money.high.under' : 'money.high.over', { high: money(high), price: money(from) })}</p>}
      {check.costs.cost !== null && (
        <>
          <h3>{t('money.where', { price: money(lines.price) })}</h3>
          <Ruler parts={partsOf(lines, adsNeeded(lines.price, own.ads), i18n)} />
          {kept >= 0 && <p className="muted small">{t('money.left', { n: Math.floor((100 * kept) / lines.price), of: TARGET_MARGIN })}</p>}
        </>
      )}
      <Supposed arrives={lines.arrives} own={own} ads {...(check.costs.cost !== null && { each: ads })} />
    </>
  );
}

/** Beside the answer: what the product leaves, or what is missing to know it. */
export function MoneyCard({ check, verdict, own }: { check: Check; verdict: Moneyed; own: Own }) {
  const { t } = useI18n();
  const asksCost = verdict.key === 'promising' && verdict.maxCost !== null;
  const title = verdict.key === 'discard' ? 'money.why' : verdict.key === 'wait' ? 'money.change.what' : 'money.title';
  return (
    <section className="card c7">
      <h2>{t(title)}</h2>
      <MoneySaid check={check} verdict={verdict} own={own} />
      <div className="actions">
        <Link className={`btn ${asksCost ? '' : 'primary'}`} to="?open=numbers" preventScrollReset>{t(asksCost ? 'money.know' : check.costs.price === null ? 'money.fill' : 'money.change')}</Link>
        {verdict.key !== 'discard' && <Link className={`btn ${asksCost ? 'primary' : ''}`} to="?open=message" preventScrollReset>{t('msg.go')}</Link>}
      </div>
    </section>
  );
}

