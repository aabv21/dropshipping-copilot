import { describe, expect, it } from 'vitest';

import { GENERAL, OF_PRODUCT, QUESTION_KEYS, type QuestionKey } from '../facts.ts';
import { matchQuestion, productNamed } from '../match.ts';

describe('a question in the words of the person', () => {
  it.each<[string, QuestionKey]>([
    ['¿Cuánto me quedó este mes?', 'month'], ['cuanto me quedo este mes', 'month'], ['CUÁNTO GANÉ', 'month'], ['que hago ahora', 'todo'], ['qué hago hoy?', 'todo'],
    ['como van mis pruebas', 'tests'], ['para cuantas pruebas me alcanza', 'budget'], ['que producto me deja mas', 'best'], ['cual es mi mejor producto', 'best'],
    ['como se usa la app', 'how'], ['cuánto gasto en publicidad por cada pedido', 'ads_per_order'], ['cuanto gasto en envios', 'shipping'],
    ['en qué se me va la plata', 'month'], ['a donde se va mi dinero', 'month'], ['en que gasto mas', 'month'], ['cuanto he gastado este mes', 'month'],
    ['cuánto vendí ayer', 'sold'], ['cuanto he vendido hoy', 'sold'], ['cuánto vendí este mes', 'sold'], ['cómo van las ventas', 'sold'], ['cuántos pedidos me hicieron esta semana', 'sold'],
    ['cómo va la prueba', 'tests'], ['cuánto puedo gastar', 'budget'], ['cuanto puedo invertir', 'budget'], ['qué es lo que más se vende', 'best'], ['cuál me deja más', 'best'],
  ])('%s', (text, key) => {
    expect(matchQuestion(text, GENERAL, 'es')).toEqual({ sure: key });
  });

  it.each<[string, QuestionKey]>([
    ['How much did I make this month?', 'month'], ['what should i do now', 'todo'], ['how are my tests going', 'tests'], ['how many tests can I afford', 'budget'],
    ['which product makes me the most', 'best'], ['how do I use the app', 'how'], ['where does my money go', 'month'], ['how much did I sell yesterday', 'sold'], ['how are my sales', 'sold'],
    ['how much can I spend', 'budget'],
  ])('in English: %s', (text, key) => {
    expect(matchQuestion(text, GENERAL, 'en')).toEqual({ sure: key });
  });

  it('offers the closest ones when none is it', () => {
    expect(matchQuestion('cuanto me cuesta traer un pedido', GENERAL, 'es')).toEqual({ near: ['ads_per_order', 'shipping'] });
  });

  it('offers nothing for something else', () => {
    expect(matchQuestion('escríbeme un poema', GENERAL, 'es')).toEqual({ near: [] });
    expect(matchQuestion('   ', GENERAL, 'es')).toEqual({ near: [] });
  });

  it.each<[string, QuestionKey]>([
    ['cuánto gané el mes pasado', 'month'], ['cuanto gane en noviembre', 'month'], ['cuánto me quedó ayer', 'month'], ['cuanto gane esta semana', 'month'], ['cuánto vendí el año pasado', 'sold'], ['cuanto vendi en los ultimos tres meses', 'sold'],
  ])('one about another time is only close to it: %s', (text, key) => {
    expect(matchQuestion(text, GENERAL, 'es')).toEqual({ near: [key] });
  });

  it('and so is one in English', () => {
    expect(matchQuestion('how much did I make last month', GENERAL, 'en')).toEqual({ near: ['month'] });
    // "May" is also a verb.
    expect(matchQuestion('how may I use the app', GENERAL, 'en')).toEqual({ sure: 'how' });
  });

  it('what was sold is not what to sell it for', () => {
    expect(matchQuestion('cuánto vendí', [...OF_PRODUCT, ...GENERAL], 'es')).toEqual({ sure: 'sold' });
    expect(matchQuestion('a cuánto lo vendo', [...OF_PRODUCT, ...GENERAL], 'es')).toEqual({ sure: 'change' });
    expect(matchQuestion('a cuánto debo venderlo', [...OF_PRODUCT, ...GENERAL], 'es')).toEqual({ sure: 'change' });
  });

  it('only finds what can be asked where the person is', () => {
    expect(matchQuestion('cuándo debo parar', GENERAL, 'es')).toEqual({ near: [] });
    expect(matchQuestion('cuándo debo parar', QUESTION_KEYS, 'es')).toEqual({ sure: 'when_stop' });
  });
});

describe('the product a question names', () => {
  const products = [{ id: 'vacuum', name: 'Aspiradora portátil para carro' }, { id: 'lamp', name: 'Lámpara de luna' }, { id: 'night', name: 'Lámpara de noche' }, { id: 'sample', name: 'Producto de prueba' }];

  it.each<[string, string | undefined]>([
    ['cómo va la aspiradora', 'vacuum'], ['ASPIRADORAS', 'vacuum'], ['por que la lampara de luna', 'lamp'],
    // Two of them, and none more than the other.
    ['como va la lampara', undefined],
    // Words of any question are not a name.
    ['como van mis pruebas', undefined], ['para cuantas pruebas me alcanza', undefined], ['que producto me deja mas', undefined], ['cuanto gane', undefined],
  ])('%s', (text, id) => {
    expect(productNamed(text, products, 'es')).toBe(id);
  });
});
