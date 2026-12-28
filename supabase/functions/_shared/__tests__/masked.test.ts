import { expect, test } from 'vitest';

import { masked } from '../masked.ts';

test.each([
  '300 123 4567', '3001234567', '300-123-4567', '300.123.4567', '(300) 123 4567', '(300) 123-4567', '300 123 45 67', '300 - 123 - 4567',
  '+573001234567', '573001234567', '+57 300 123 4567', '(+57) 300 123 4567', '0057 300 1234567',
])('a cell phone is hidden, however it is written: %s', (phone) => {
  expect(masked(`Devolución a Ana ${phone}, urgente`)).toBe('Devolución a Ana (…), urgente');
});

test('an email is hidden', () => { expect(masked('Escribe a ana@example.com ya')).toBe('Escribe a (…@…) ya'); });

test.each(['Gasté 45.000 en anuncios', '3.001.234.567', '300.123.456', '$ 350 000 y 45 000', 'Guía 30012345678', 'De 300 a 123 y 4567', 'El 3/12/2026, 300 pedidos'])('an amount, a day or a guide stays: %s', (text) => {
  expect(masked(text)).toBe(text);
});
