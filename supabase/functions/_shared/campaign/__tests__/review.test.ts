import { describe, expect, test } from 'vitest';

import { review, type Why } from '../review.ts';

const CAUGHT: Record<Why, readonly (readonly [text: string, words: string])[]> = {
  reader: [
    ['¿Sufres de insomnio?', 'Sufres de insomnio'], ['¿Tu hijo sufre de ansiedad por las noches?', 'sufre de ansiedad'], ['Para tu diabetes', 'tu diabetes'],
    ['¿Tienes acné?', 'Tienes acné'], ['¿Estás gordo?', 'Estás gordo'], ['¿Eres diabética?', 'Eres diabética'],
  ],
  cure: [
    ['cura el insomnio', 'cura el insomnio'], ['Elimina las varices', 'Elimina las varices'], ['Adiós al dolor de espalda', 'Adiós al dolor'],
    ['Alivia la migraña', 'Alivia la migraña'], ['Un masajeador milagroso', 'milagroso'], ['Con efecto terapéutico', 'terapéutico'],
  ],
  promise: [
    ['baja 10 kilos en una semana', 'baja 10 kilos'], ['Resultados garantizados', 'Resultados garantizados'], ['100 % efectivo', '100 % efectivo'],
    ['Nunca falla', 'Nunca falla'], ['La mejor del mundo', 'La mejor del mundo'], ['Pierde tres tallas', 'Pierde tres tallas'],
  ],
  before: [
    ['Antes $ 180.000', 'Antes $ 180.000'], ['Antes costaba 180 mil', 'Antes costaba 180 mil'], ['Con 50 % de descuento', '50 % de descuento'],
    ['A mitad de precio', 'mitad de precio'], ['De $180.000 a $99.900', 'De $180.000 a $99.900'], ['Está rebajada', 'rebajada'],
  ],
  hurry: [
    ['Cómprala solo hoy', 'solo hoy'], ['Últimas unidades', 'Últimas unidades'], ['Quedan pocas', 'Quedan pocas'],
    ['Por tiempo limitado', 'Por tiempo limitado'], ['Se agotan rápido', 'Se agotan'], ['Pídela antes de que se acaben', 'antes de que se acaben'],
  ],
  testimony: [
    ['«Me encantó», Laura', '«Me encantó», Laura'], ['"Muy buena compra" - Andrés', '"Muy buena compra" - Andrés'], ['Mis clientes dicen que es buena', 'Mis clientes dicen'],
    ['Más de 5.000 clientes', 'Más de 5.000 clientes'], ['Calificada con 5 estrellas', '5 estrellas'], ['El más vendido del año', 'El más vendido'],
  ],
  brand: [
    ['Tenis Nike', 'Nike'], ['Vaso estilo Stanley', 'Stanley'], ['Mochila de Hello Kitty', 'Hello Kitty'], ['Lámpara de Pokémon', 'Pokémon'], ['Audífonos tipo AirPods', 'AirPods'], ['Bolso Louis Vuitton', 'Louis Vuitton'],
  ],
};

const FINE: Record<Why, readonly string[]> = {
  reader: ['Una luz suave para la noche', 'Tienes 30 días para devolverla', 'Tu hijo la enciende con un toque', 'No sufre con el agua ni con el polvo'],
  cure: ['La madera se cura al sol', 'Quita el polvo de la silla', 'Reduce el ruido del ventilador', 'Trata bien la madera'],
  promise: ['Baja el volumen con un botón', 'Pesa 2 kilos', 'Tiene garantía de 3 meses', 'Mejor con las dos manos'],
  before: ['Pagas cuando te llega', 'Úsala antes de dormir', 'Cuesta $ 99.900', 'Llega antes de 2 días'],
  hurry: ['hoy lo envías', 'Funciona solo con un toque', 'La batería se acaba en 8 horas', 'Quedan bien en la pared'],
  testimony: ['El modo «Noche» se enciende con un toque', 'Pone estrellas en el techo', 'Les encanta a los niños', 'Usa el modo «Luna». Con un toque cambia'],
  brand: ['Funda para iPhone', 'Compatible con PlayStation', 'Una manzana de madera', 'Se ve como un cielo'],
};

describe.each(Object.entries(CAUGHT) as [Why, (typeof CAUGHT)[Why]][])('%s', (why, caught) => {
  test.each(caught)('"%s" is caught', (text, words) => {
    expect(review(text)).toEqual([{ words, at: text.indexOf(words), why }]);
  });
  test.each(FINE[why])('"%s" is fine', (text) => {
    expect(review(text)).toEqual([]);
  });
});

test('all of them, in the order they appear, and one for each place', () => {
  const text = '¿Tu hijo sufre de insomnio? Lámpara de luna cura el insomnio en una semana. Antes $ 180.000, solo hoy $ 99.900.';
  expect(review(text).map(({ words, why }) => [words, why])).toEqual([['sufre de insomnio', 'reader'], ['cura el insomnio', 'cure'], ['Antes $ 180.000', 'before'], ['solo hoy', 'hurry']]);
  expect(review('Cura tu insomnio').map(({ words, why }) => [words, why])).toEqual([['Cura tu insomnio', 'cure']]);
});

test('capitals, accents and characters that cannot be seen do not hide a word', () => {
  expect(review('CÚRA EL INSÓMNIO')).toHaveLength(1);
  expect(review('cu\u200Bra el in\u00ADsomnio')).toHaveLength(1);
  expect(review('ｃｕｒａ el insomnio')).toHaveLength(1);
});

test('two sentences are not one', () => {
  expect(review('Funciona solo. Hoy la envías.')).toEqual([]);
});

test('a very long text takes no time', () => {
  const start = performance.now();
  review('"solo cura tu '.repeat(2_000));
  expect(performance.now() - start).toBeLessThan(1_000);
});
