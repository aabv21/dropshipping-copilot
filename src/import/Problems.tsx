import { useI18n } from '../i18n/index.ts';
import type { Wrong } from './rows.ts';

/** The rest is said with a number: a longer list isn't read, and the file has to be corrected anyway. */
export const MOST_PROBLEMS = 50;

/** The rows that couldn't be understood, by the number they have in the file. */
export function Problems({ problems }: { problems: readonly Wrong[] }) {
  const { t } = useI18n();
  return (
    <>
      <table className="parts"><tbody>{problems.slice(0, MOST_PROBLEMS).map(({ at, what }) => <tr key={at}><th scope="row"><span className="num">{t('import.problems.row', { n: at })}</span></th><td>{t(what)}</td></tr>)}</tbody></table>
      {problems.length > MOST_PROBLEMS && <p>{t('import.problems.more', { n: problems.length - MOST_PROBLEMS })}</p>}
      <p className="muted small">{t('import.problems.why')}</p>
    </>
  );
}
