import { Link, useSearchParams } from 'react-router';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { durationName } from '../i18n/dates.ts';
import { type I18n, useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { minutesOf, type Timer, useTimer } from './timer.ts';

export function timerText(timer: Timer, { locale, t }: I18n): string {
  if (timer.to !== undefined) return t('time.stopped', { time: durationName(Math.max(1, minutesOf(timer)), locale) });
  const from = new Date(timer.from);
  // In Spanish, one o'clock is the only hour said in singular.
  return t(from.getHours() % 12 === 1 ? 'time.running.one' : 'time.running', { time: new Intl.DateTimeFormat(REGION[locale], { hour: 'numeric', minute: '2-digit' }).format(from) });
}

/** Opens the panel to record time over the period being seen. With a timer going, it says so. */
export function TimeLink() {
  const i18n = useI18n();
  const timer = useTimer();
  const [params] = useSearchParams();
  const to = new URLSearchParams(params);
  to.set('open', 'time');
  return <Link className="btn quiet" to={`/ledger/numbers?${to.toString()}`} preventScrollReset><Icon name="clock" />{timer === null ? i18n.t('time.title') : timerText(timer, i18n)}</Link>;
}
