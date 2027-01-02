import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { Fact, QuestionKey } from '../../supabase/functions/_shared/ask/facts.ts';
import { TARGET_MARGIN } from '../../supabase/functions/_shared/decision/money.ts';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayName, dayOf, monthSaid } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { hasScore, LOOK, useWhy } from '../market/Answer.tsx';
import { stepsOf } from '../market/steps.ts';
import { type Check, useChecks } from '../market/useChecks.ts';
import { useJudge } from '../market/useJudge.ts';
import { pesos, signed } from '../market/words.ts';
import { HealthChip } from '../trials/TestLine.tsx';
import { sayGot, sayOrders } from '../trials/words.ts';
import { Icon } from '../ui/Icon.tsx';

type Of<Key extends Fact['key']> = Extract<Fact, { key: Key }>;

/** Where the numbers of a product are written. It goes after the page of that product. */
const NUMBERS = '/check?open=numbers';
/** What to write down first, and where, when something can't be answered yet. */
const FIRST: Record<QuestionKey, readonly [text: MessageKey, go: MessageKey, to: string]> = {
  month: ['talk.none.month', 'empty.log', '/ledger?open=new'], ads_per_order: ['talk.none.each', 'empty.log', '/ledger?open=new'], shipping: ['talk.none.each', 'empty.log', '/ledger?open=new'],
  sold: ['talk.none.sold', 'empty.log', '/ledger?open=new'], best: ['talk.none.best', 'talk.see.orders', '/ledger/orders'], budget: ['budget.missing', 'budget.set', '/more?open=budget'],
  tests: ['talk.none.tests', 'talk.go.radar', '/radar'], test_now: ['talk.none.test', 'talk.go.radar', '/radar'], when_stop: ['talk.none.test', 'talk.go.radar', '/radar'], limit_left: ['talk.none.test', 'talk.go.radar', '/radar'],
  why: ['radar.missing', 'talk.go.radar', '/radar'], change: ['talk.none.costs', 'money.fill', NUMBERS], most_per_order: ['talk.none.costs', 'money.fill', NUMBERS], costs_most: ['talk.none.costs', 'money.fill', NUMBERS],
  todo: ['talk.todo.none', 'talk.go.radar', '/radar'], how: ['talk.todo.none', 'talk.go.radar', '/radar'],
};
const USES = [['check', '/radar'], ['camera', '/camera'], ['test', '/radar?list=tests'], ['write', '/ledger?open=new'], ['numbers', '/ledger/numbers'], ['more', '/more']] as const;

/** Where an answer comes from, and the way to check it. */
const Source = ({ children, to, go }: { children: ReactNode; to: string; go: MessageKey }) => <p className="source">{children} <Link to={to}>{useI18n().t(go)}</Link></p>;
const Big = ({ minor }: { minor: number }) => <p className="figure num">{pesos(minor, useI18n())}</p>;

function Month({ fact: { month, kept, cameIn, wentOut, most, mostAmount, delivered, expenses, uncosted } }: { fact: Of<'month'> }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const from = t('talk.from.month', { delivered: t(delivered === 1 ? 'talk.deliveries.one' : 'talk.deliveries.other', { n: delivered }), expenses: t(expenses === 1 ? 'talk.expenses.one' : 'talk.expenses.other', { n: expenses }), month: monthSaid(month, locale) });
  return (
    <>
      {kept === null ? <p>{t('talk.month.early', { amount: pesos(wentOut, i18n) })}</p> : (
        <>
          {kept < 0 && <p>{t('ledger.lost')}</p>}
          <p className={`figure num ${kept < 0 ? 'neg' : ''}`}>{pesos(Math.abs(kept), i18n)}</p>
          <p>{t('home.lost.of', { in: pesos(cameIn, i18n), out: pesos(wentOut, i18n) })}{most !== null && ` ${t('talk.month.most', { part: t(`part.${most}`).toLocaleLowerCase(), amount: pesos(mostAmount, i18n) })}`}</p>
          {uncosted > 0 && <p>{t(uncosted === 1 ? 'num.uncosted.one' : 'num.uncosted.other', { n: uncosted })}</p>}
        </>
      )}
      <Source to="/ledger" go="talk.see.ledger">{from}</Source>
    </>
  );
}

function Sold({ fact: { times } }: { fact: Of<'sold'> }) {
  const i18n = useI18n();
  return (
    <>
      <table className="parts"><tbody>
        {times.map(({ when, orders, amount }) => <tr key={when}><th scope="row">{i18n.t(`talk.sold.${when}`)}<br /><span className="muted small">{sayOrders(orders, i18n)}</span></th><td><span className="num">{pesos(amount, i18n)}</span></td></tr>)}
      </tbody></table>
      <Source to="/ledger/orders" go="talk.see.orders">{i18n.t('talk.from.sold')}</Source>
    </>
  );
}

function ToDo({ fact: { steps } }: { fact: Of<'todo'> }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (steps.length === 0) return <p>{t('talk.todo.none')}</p>;
  const say = (step: Of<'todo'>['steps'][number]): { title: string; text: string; go: MessageKey; to: string } => {
    switch (step.do) {
      case 'stop_ad': case 'start_ad': return { title: t(step.do === 'stop_ad' ? 'talk.todo.ad' : 'talk.todo.again', { ad: t(`camp.angle.${step.angle}`), product: step.product }), text: sayGot(step, i18n), go: 'went.see', to: `/radar/${step.id}/results` };
      case 'stop': return step.why === 'limit'
        ? { title: t('talk.todo.stop', { product: step.product }), text: `${t('stop.limit')}.`, go: 'talk.see.test', to: `/radar/${step.id}` }
        : { title: t('talk.todo.bad', { product: step.product }), text: `${step.why === 'ads' ? t('went.over.why') : `${t('test.bad')}.`} ${t('test.bad.save', { left: pesos(step.left, i18n) })}`, go: 'talk.see.test', to: `/radar/${step.id}` };
      case 'write_ads': return { title: t('talk.todo.write', { product: step.product }), text: t('test.unwritten.now'), go: 'test.unwritten.write', to: `/radar/${step.id}` };
      case 'confirm': return { title: t(step.orders === 1 ? 'talk.todo.confirm.one' : 'talk.todo.confirm.other', { n: step.orders }), text: t(step.orders === 1 ? 'talk.todo.late.one' : 'talk.todo.late.other'), go: 'talk.see.orders', to: '/ledger/orders' };
      case 'test': return { title: t('talk.todo.test'), text: t('talk.todo.best', { product: step.product }), go: 'talk.see.product', to: `/radar/${step.id}` };
      case 'check': return { title: t('empty.1'), text: t('empty.1.text'), go: 'talk.go.radar', to: '/radar' };
    }
  };
  return (
    <ol className="steps">
      {steps.map(say).map(({ title, text, go, to }) => <li key={title}><h4>{title}</h4><p>{text}</p><div className="actions"><Link className="btn" to={to}>{t(go)}</Link></div></li>)}
    </ol>
  );
}

function Tests({ fact: { tests } }: { fact: Of<'tests'> }) {
  const i18n = useI18n();
  return (
    <ul className="list">
      {tests.map(({ id, about, product, health, spent, limit }) => (
        <li key={id}>
          <div className="row"><h4><Link to={`/radar/${about}${health === 'waiting' ? `?test=${id}` : ''}`}>{product}</Link></h4><HealthChip health={health} /></div>
          <p>{i18n.t('tests.spent', { spent: pesos(spent, i18n), limit: pesos(limit, i18n) })}</p>
        </li>
      ))}
    </ul>
  );
}

function Best({ fact: { id, product, kept, delivered, from } }: { fact: Of<'best'> }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  return (
    <>
      {kept > 0 ? (
        <>
          <p className="lead">{product}</p>
          <p>{t(delivered === 1 ? 'talk.best.one' : 'talk.best.other', { amount: pesos(kept, i18n), n: delivered })}</p>
        </>
      ) : <p>{t('talk.best.none', { product, amount: pesos(-kept, i18n) })}</p>}
      <Source to={`/ledger/numbers?month=3m&product=${id}`} go="talk.see.its">{t('talk.from.since', { day: dayName(from, locale) })}</Source>
    </>
  );
}

function PerOrder({ fact: { key, amount, orders, from } }: { fact: Of<'ads_per_order' | 'shipping'> }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  return (
    <>
      <Big minor={amount} />
      <p>{t(`talk.each.${key}`)}</p>
      <Source to="/ledger/numbers?month=3m" go="talk.see.numbers">{t('talk.from.orders', { orders: sayOrders(orders, i18n), day: dayName(from, locale) })}</Source>
    </>
  );
}

/** About the limit of a test: when to stop, or what is left of it. */
function Limit({ fact: { key, spent, limit, left, most, unwritten } }: { fact: Of<'when_stop' | 'limit_left'> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const said = { spent: pesos(spent, i18n), limit: pesos(limit, i18n) };
  const missing = unwritten > 0 && t(unwritten === 1 ? 'talk.unwritten.one' : 'talk.unwritten.other', { n: unwritten });
  if (key === 'limit_left') return <><Big minor={left} /><p>{t('talk.limit.spent', said)}</p>{missing !== false && <p>{missing}{left > 0 && t('talk.unwritten.less')}.</p>}</>;
  return (
    <>
      <p>{t(left === 0 ? 'talk.stop.now' : 'talk.stop.at', said)}</p>
      {left > 0 && most !== null && <p>{t('talk.stop.each', { most: pesos(most, i18n) })}</p>}
      {missing !== false && <p>{missing}.</p>}
    </>
  );
}

/** The same sentence as on the page of the product, and the account behind it. */
function Why({ check, verdict, fact: { why: reason, beforeAds, adsNeeded } }: { check: Check; verdict: Verdict; fact: Of<'product'> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const why = useWhy(check, verdict, stepsOf(check, dayOf(new Date())));
  return (
    <>
      <p>{why}</p>
      {hasScore(verdict) && verdict.score.learned !== 0 && <p>{t('talk.learned', { n: signed(verdict.score.learned, i18n) })}</p>}
      {beforeAds !== null && adsNeeded !== null && <p>{t(beforeAds < 0 ? 'talk.sale.loses' : 'talk.sale', { before: pesos(Math.abs(beforeAds), i18n), ads: pesos(adsNeeded, i18n) })}{reason === 'money' && ` ${t('talk.sale.aim', { n: TARGET_MARGIN })}`}</p>}
    </>
  );
}
function Product({ fact }: { fact: Of<'product'> }) {
  const { t } = useI18n();
  const check = useChecks().data?.find(({ id }) => id === fact.id);
  const judging = useJudge();
  const { icon, tone } = LOOK[fact.verdict];
  return (
    <>
      <p className={`figure answer ${tone}`}><Icon name={icon} />{t(`verdict.${fact.verdict}`)}</p>
      {check !== undefined && judging !== undefined && <Why check={check} verdict={judging.judge(check)} fact={fact} />}
    </>
  );
}

function Change({ page, fact: { works, maxCost, cost, minPrice, price } }: { page: string; fact: Of<'change'> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const now = (minor: number) => <><br /><span className="muted small">{t('talk.change.today', { amount: pesos(minor, i18n) })}</span></>;
  return (
    <>
      {works ? <p>{t('talk.change.works')}</p>
        : maxCost !== null && minPrice !== null && cost !== null ? (
          <>
            <p>{t('talk.change.either')}</p>
            <table className="parts"><tbody>
              <tr><th scope="row">{t('talk.change.cost')}</th><td><span className="num">{pesos(maxCost, i18n)}</span>{now(cost)}</td></tr>
              <tr><th scope="row">{t('talk.change.price')}</th><td><span className="num">{pesos(minPrice, i18n)}</span>{now(price)}</td></tr>
            </tbody></table>
          </>
        ) : <p>{maxCost !== null ? t('money.cost.only', { cost: pesos(maxCost, i18n) }) : minPrice !== null ? t('money.price', { now: pesos(price, i18n), price: pesos(minPrice, i18n) }) : t('money.never')}</p>}
      <Source to={`${page}${NUMBERS}`} go="talk.change.go">{t('talk.from.product')}</Source>
    </>
  );
}

function WhatIf({ fact: { beforeAds, adsNeeded, guessedAds, works } }: { fact: Of<'what_if'> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const left = beforeAds - adsNeeded;
  return (
    <>
      <p className={`figure answer ${works ? 'pos' : 'neg'}`}><Icon name={works ? 'check' : 'cross'} />{t(works ? 'talk.if.yes' : 'talk.if.no')}</p>
      <p>{t(beforeAds < 0 ? 'talk.if.loses' : 'talk.if', { before: pesos(Math.abs(beforeAds), i18n), ads: pesos(adsNeeded, i18n) })}</p>
      <p>{t(left < 0 ? 'talk.if.lost' : works ? 'talk.if.left' : 'talk.if.little', { left: pesos(Math.abs(left), i18n), n: TARGET_MARGIN })}</p>
      {guessedAds && <p className="source">{t('talk.guess')}</p>}
    </>
  );
}

/** What the app worked out, in words. `about` is the product it was asked of. */
export function Answer({ fact, about }: { fact: Fact; about?: string | undefined }) {
  const i18n = useI18n();
  const { t } = i18n;
  const page = `/radar/${about ?? ''}`;
  switch (fact.key) {
    case 'month': return <Month fact={fact} />;
    case 'sold': return <Sold fact={fact} />;
    case 'todo': return <ToDo fact={fact} />;
    case 'tests': return <Tests fact={fact} />;
    case 'best': return <Best fact={fact} />;
    case 'ads_per_order': case 'shipping': return <PerOrder fact={fact} />;
    case 'when_stop': case 'limit_left': return <Limit fact={fact} />;
    case 'product': return <Product fact={fact} />;
    case 'change': return <Change page={page} fact={fact} />;
    case 'what_if': return <WhatIf fact={fact} />;
    case 'budget': return (
      <>
        {fact.tests === 0 ? <p>{t('budget.none')}</p> : <p className="figure">{t(fact.tests === 1 ? 'budget.test.one' : 'budget.test.other', { n: fact.tests })}</p>}
        <p>{t('talk.budget.free', { free: pesos(Math.max(0, fact.free), i18n) })}</p>
        <Source to="/more" go="talk.see.budget">{t('talk.from.budget')}</Source>
      </>
    );
    case 'most_per_order': return fact.amount === 0 ? <p>{t('start.most.none')}</p> : <><Big minor={fact.amount} /><p>{t('start.most.what', { n: TARGET_MARGIN })}</p></>;
    case 'costs_most': return (
      <>
        <p className="figure">{t(`part.${fact.part}`)}</p>
        <p>{t('talk.costs', { amount: pesos(fact.amount, i18n), price: pesos(fact.price, i18n) })}</p>
        {fact.guessedAds && <p className="source">{t('talk.guess')}</p>}
      </>
    );
    case 'how': return (
      <ul className="list">
        {USES.map(([use, to]) => <li key={use}><h4><Link to={to}>{t(`talk.how.${use}`)}</Link></h4><p className="muted">{t(`talk.how.${use}.text`)}</p></li>)}
      </ul>
    );
    case 'nothing': {
      const [text, go, to] = FIRST[fact.about];
      return <><p>{t(text)}</p><div className="actions"><Link className="btn" to={to === NUMBERS ? `${page}${NUMBERS}` : to}>{t(go)}</Link></div></>;
    }
  }
}
