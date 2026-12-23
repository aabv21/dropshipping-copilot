import { useI18n } from '../i18n/index.ts';
import { Field } from '../ui/Field.tsx';
import { Select } from '../ui/Select.tsx';
import { useProducts } from './useProducts.ts';

/** `id` is empty for the whole business. `name` is a string while a new product is being written. */
export type PickedProduct = { id: string; name: string | null };

const NEW = 'new';

/** `none` is the option of not choosing any. */
export function ProductPicker({ label, none, picked, error, onChange }: { label: string; none: string; picked: PickedProduct; error: string | null; onChange: (picked: PickedProduct) => void }) {
  const { t } = useI18n();
  const { data: products = [] } = useProducts();
  return (
    <>
      <Select label={label} name="product" value={picked.name === null ? picked.id : NEW} error={picked.name === null ? error : null}
        onChange={({ target }) => { onChange(target.value === NEW ? { id: '', name: '' } : { id: target.value, name: null }); }}>
        <option value="">{none}</option>
        {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        <option value={NEW}>{t('product.add')}</option>
      </Select>
      {picked.name !== null && (
        <Field label={t('product.name')} name="name" maxLength={120} autoComplete="off" autoFocus value={picked.name} error={error}
          onChange={({ target }) => { onChange({ id: '', name: target.value }); }} />
      )}
    </>
  );
}
