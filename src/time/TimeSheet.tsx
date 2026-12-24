import { type SyntheticEvent, useEffect, useReducer, useRef, useState } from 'react';

import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { dayName, dayOf, durationName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, useProductId, useProducts } from '../products/useProducts.ts';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { timerText } from './TimeLink.tsx';
import { minutesOf, setTimer, useTimer } from './timer.ts';
import { useTime, useWriteTime } from './useTime.ts';

/** The most one record can have, here and in the database. */
const DAY = 1_440;

type Recording = { record: (id: string, day: string, minutes: number) => Promise<MessageKey | null> };

/** A button that asks before losing something. */
function Losing({ what, label, yes, busy = false, onYes }: { what: string; label?: string; yes: string; busy?: boolean; onYes: () => void }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="btn quiet" aria-label={label} onClick={() => { setAsking(true); }}>{what}</button>;
  return (
    <>
      <button type="button" className="btn danger" aria-disabled={busy} onClick={onYes}>{yes}</button>
      <button type="button" className="btn" autoFocus onClick={() => { setAsking(false); }}>{t('entry.cancel.no')}</button>
    </>
  );
}

function Stopwatch({ product, record }: { product: PickedProduct } & Recording) {
  const i18n = useI18n();
  const { t } = i18n;
  const timer = useTimer();
  const { busy, error, run } = useTask<MessageKey>();
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const ticking = setInterval(tick, 1_000);
    return () => { clearInterval(ticking); };
  }, []);

  if (timer === null) {
    return <div className="actions"><button type="button" className="btn primary" autoFocus onClick={() => { setTimer({ id: crypto.randomUUID(), from: Date.now(), product }); }}><Icon name="clock" />{t('time.start')}</button></div>;
  }
  const minutes = minutesOf(timer);
  const stop = () => {
    void run(async () => {
      const stopped = { ...timer, to: timer.to ?? Date.now() };
      setTimer(stopped);
      const failure = await record(timer.id, dayOf(new Date(timer.from)), Math.max(1, minutesOf(stopped)));
      if (failure === null) setTimer(null);
      return failure;
    });
  };
  return (
    <div className="aside form">
      <p>{timerText(timer, i18n)}</p>
      <p className="hero num" role="timer">{Math.floor(minutes / 60)}:{String(minutes % 60).padStart(2, '0')}</p>
      {minutes > DAY && <p>{t('time.forgotten')}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {minutes <= DAY && <button type="button" className="btn primary" autoFocus aria-disabled={busy} onClick={stop}>{t('time.stop')}</button>}
        <Losing what={t('time.drop')} yes={t('time.drop.yes')} onYes={() => { setTimer(null); }} />
      </div>
    </div>
  );
}

const whole = (text: string) => (/^\d{0,4}$/.test(text.trim()) ? Number(text) : Number.NaN);

function ByHand({ record }: Recording) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  // One per form, so saving again after a lost answer can't record it twice.
  const [id] = useState(() => crypto.randomUUID());
  const today = dayOf(new Date());
  const [typed, setTyped] = useState({ hours: '', minutes: '', day: today });
  const [problem, setProblem] = useState<'hours' | 'day' | null>(null);
  const change = (part: Partial<typeof typed>) => { setTyped({ ...typed, ...part }); setProblem(null); };

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minutes = whole(typed.hours) * 60 + whole(typed.minutes);
    const found = !(minutes >= 1 && minutes <= DAY) ? 'hours' : typed.day < '2000-01-01' || typed.day > today ? 'day' : null;
    setProblem(found);
    if (found === null) {
      void run(() => record(id, typed.day, minutes));
      return;
    }
    const input = event.currentTarget.elements.namedItem(found);
    if (input instanceof HTMLElement) input.focus();
  };
  return (
    <form className="form" noValidate onSubmit={submit}>
      <div className="pair">
        <Field label={t('time.hours')} name="hours" inputMode="numeric" autoComplete="off" value={typed.hours} error={problem === 'hours' ? t('time.wrong') : null} onChange={({ target }) => { change({ hours: target.value }); }} />
        <Field label={t('time.minutes')} name="minutes" inputMode="numeric" autoComplete="off" value={typed.minutes} onChange={({ target }) => { change({ minutes: target.value }); }} />
        <Field label={t('form.day')} name="day" type="date" min="2000-01-01" max={today} value={typed.day} error={problem === 'day' ? t('form.day.wrong') : null} onChange={({ target }) => { change({ day: target.value }); }} />
      </div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="submit" className="btn" aria-disabled={busy}>{t('time.save')}</button></div>
    </form>
  );
}

function Recorded({ period, when }: { period: Period; when: string }) {
  const { locale, t } = useI18n();
  const { data: rows = [] } = useTime(period);
  const { data: products = [] } = useProducts();
  const { remove } = useWriteTime();
  const { busy, error, run } = useTask<MessageKey>();
  const title = useRef<HTMLHeadingElement>(null);
  if (rows.length === 0) return null;
  const names = new Map(products.map(({ id, name }) => [id, name]));
  return (
    <section className="form">
      <h3 id="recorded" ref={title} tabIndex={-1}>{t('time.list', { when })}</h3>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <ul className="list" aria-labelledby="recorded">
        {rows.toReversed().sort((a, b) => b.day.localeCompare(a.day)).map(({ id, day, minutes, product_id }) => {
          const said = { day: dayName(day, locale), time: durationName(minutes, locale) };
          const product = names.get(product_id ?? '');
          return (
            <li key={id}>
              <div className="row"><p>{said.day}{product !== undefined && `, ${product}`}</p><strong className="num">{said.time}</strong></div>
              <div className="actions">
                <Losing what={t('time.delete')} label={t('time.delete.which', said)} yes={t('time.delete.yes')} busy={busy} onYes={() => {
                  void run(async () => {
                    const failure = await remove(id);
                    // Its button is gone with it, and the focus has to be somewhere.
                    if (failure === null) title.current?.focus();
                    return failure;
                  });
                }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Records time worked, with a timer or by hand, and shows what there is of a period. */
export function TimeSheet({ period, when, onClose, onSaved }: { period: Period; when: string; onClose: () => void; onSaved: (day: string) => void }) {
  const { t } = useI18n();
  const timer = useTimer();
  const [product, setProduct] = useState<PickedProduct>(timer?.product ?? { id: '', name: null });
  const productId = useProductId();
  const { add } = useWriteTime();
  const record: Recording['record'] = async (id, day, minutes) => {
    if (product.name?.trim() === '') return 'product.name.missing';
    const picked = await productId(product);
    if ('error' in picked) return picked.error;
    const failure = await add({ id, day, minutes, product_id: picked.id === '' ? null : picked.id });
    if (failure === null) onSaved(day);
    return failure;
  };
  return (
    <Sheet title={t('time.title')} onClose={onClose}>
      <p>{t('time.why')}</p>
      <ProductPicker label={t('num.product')} none={t('product.none')} picked={product} error={null} onChange={(picked) => {
        setProduct(picked);
        if (timer !== null) setTimer({ ...timer, product: picked });
      }} />
      <Stopwatch product={product} record={record} />
      <p className="or muted">{t('time.or')}</p>
      <ByHand record={record} />
      <Recorded period={period} when={when} />
    </Sheet>
  );
}
