import { dayName, dayOf, monthSaid, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import type { limitOf } from './AssistantReply.tsx';

/** Why the assistant can't do more of something for now, and when it can. */
export function NoMore({ limit, most, again }: { limit: NonNullable<ReturnType<typeof limitOf>>; most: number; again: string | null }) {
  const { t, locale } = useI18n();
  const month = dayOf(new Date()).slice(0, 7);
  return (
    <div className="aside said">
      <p><strong>{limit === 'month' ? t('camp.ai.none', { n: most, month: monthSaid(month, locale) }) : t(limit === 'cap' ? 'talk.no.cap' : 'camp.ai.today')}</strong></p>
      <p>{limit === 'month' ? t('camp.ai.none.until', { n: most, day: dayName(`${moveMonth(month, 1)}-01`, locale) }) : t('camp.ai.today.until', { day: dayName(String(again), locale) })}</p>
    </div>
  );
}
