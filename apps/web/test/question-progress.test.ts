import { describe, expect, it } from 'vitest';
import { type AskedQuestion, askedFirst, questionProgress } from '../src/questions/progress.js';

const answered: AskedQuestion = { id: 'birthDate', answer: '2018' };
const unknown: AskedQuestion = { id: 'residenceCountry', answer: null };
const open: AskedQuestion = { id: 'allParents' };
const later: AskedQuestion = { id: 'allSpouses', later: true };

describe('questionProgress', () => {
  it.each([
    ['nothing asked', [], { answered: 0, total: 0 }],
    ['"Não sei" as an answer', [answered, unknown, open], { answered: 2, total: 3 }],
    ['a question left for later out of the count', [answered, later], { answered: 1, total: 1 }],
  ])('counts %s', (_label, questions, expected) => {
    expect(questionProgress(questions)).toEqual(expected);
  });

  it('lists only the questions asked first', () => {
    expect(askedFirst([open, later])).toEqual([open]);
  });
});
