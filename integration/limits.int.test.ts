import { afterAll, expect, test } from 'vitest';

import { removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

test('many products sent in several requests at once never go over the limit', async () => {
  const { person } = await signedIn();
  const send = (batch: number) => person.from('products').insert(Array.from({ length: 200 }, (_, index) => ({ id: crypto.randomUUID(), name: `Producto ${String(batch)}-${String(index)}` })));
  const answers = await Promise.all([1, 2, 3, 4].map(send));
  expect(answers.filter(({ error }) => error === null)).toHaveLength(2);
  expect(answers.flatMap(({ error }) => error?.message ?? [])).toEqual(['too_many_products', 'too_many_products']);
  expect((await person.from('products').select('*', { count: 'exact', head: true })).count).toBe(400);
});
