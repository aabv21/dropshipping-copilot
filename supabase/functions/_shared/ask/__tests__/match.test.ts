import { describe, expect, it } from 'vitest';

import { QUESTION_KEYS, type QuestionKey } from '../facts.ts';
import { matchQuestion } from '../match.ts';

const GENERAL: QuestionKey[] = ['month', 'todo', 'tests', 'budget', 'best', 'how', 'ads_per_order', 'shipping'];

describe('a question in the words of the person', () => {
  it.each<[string, QuestionKey]>([
    ['¿Cuánto me quedó este mes?', 'month'], ['cuanto me quedo este mes', 'month'], ['CUÁNTO GANÉ', 'month'], ['que hago ahora', 'todo'], ['qué hago hoy?', 'todo'],
    ['como van mis pruebas', 'tests'], ['para cuantas pruebas me alcanza', 'budget'], ['que producto me deja mas', 'best'], ['cual es mi mejor producto', 'best'],
    ['como se usa la app', 'how'], ['cuánto gasto en publicidad por cada pedido', 'ads_per_order'], ['cuanto gasto en envios', 'shipping'],
  ])('%s', (text, key) => {
    expect(matchQuestion(text, GENERAL, 'es')).toEqual({ sure: key });
  });

  it.each<[string, QuestionKey]>([
    ['How much did I make this month?', 'month'], ['what should i do now', 'todo'], ['how are my tests going', 'tests'], ['how many tests can I afford', 'budget'],
    ['which product makes me the most', 'best'], ['how do I use the app', 'how'],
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

  it('only finds what can be asked where the person is', () => {
    expect(matchQuestion('cuándo debo parar', GENERAL, 'es')).toEqual({ near: [] });
    expect(matchQuestion('cuándo debo parar', QUESTION_KEYS, 'es')).toEqual({ sure: 'when_stop' });
  });
});
