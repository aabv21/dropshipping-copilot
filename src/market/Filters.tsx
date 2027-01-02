import type { RefObject } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Select } from '../ui/Select.tsx';
import { CHOICES, type Filters as Chosen, PRICES } from './filters.ts';
import type { Check } from './useChecks.ts';
import { pesos } from './words.ts';

/** To see only some of the products. `shown` is how many are left, and `title` takes the focus when the button that clears them goes away. */
export function Filters({ checks, chosen, shown, title, onChoose }: { checks: readonly Check[]; chosen: Chosen; shown: number; title: RefObject<HTMLHeadingElement | null>; onChoose: (chosen: Record<string, string>) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const kinds = CHOICES.kind.filter((kind) => kind === chosen.kind || checks.some(({ niche }) => niche === kind));
  const between = { low: pesos(PRICES.low, i18n), high: pesos(PRICES.high, i18n) };
  const isOn = Object.keys(chosen).length > 0;
  const pick = (key: keyof Chosen, label: string, options: readonly (readonly [value: string, name: string])[]) => (
    <Select label={label} value={chosen[key] ?? ''} onChange={({ target }) => { onChoose({ ...chosen, [key]: target.value }); }}>
      <option value="">{t('filter.all')}</option>
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </Select>
  );
  return (
    <>
      <div className="pair">
        {pick('kind', t('add.kind'), kinds.map((kind) => [kind, t(`niche.${kind}`)]))}
        {pick('price', t('filter.price'), CHOICES.price.map((price) => [price, t(`filter.price.${price}`, between)]))}
        {pick('data', t('filter.data'), CHOICES.data.map((data) => [data, t(`level.${data}`)]))}
      </div>
      <div className="row">
        <p role="status">{isOn && t(shown === 0 ? 'filter.nothing' : 'filter.shown', { n: shown, all: checks.length })}</p>
        {isOn && <button type="button" className="btn quiet" onClick={() => { onChoose({}); title.current?.focus(); }}>{t('filter.clear')}</button>}
      </div>
    </>
  );
}
