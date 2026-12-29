import { describe, expect, it } from 'vitest';
import { type DecisiveQuestion, questionGroups } from '../src/results/questions.js';

const asked = (
  personId: string,
  question: DecisiveQuestion['question'],
  decides: number,
  kept = true,
): DecisiveQuestion => ({ personId, question, decides, kept });

describe('questionGroups', () => {
  it('shows the four that change most results, by person, and sets the rest apart', () => {
    const { top, rest, restCount } = questionGroups([
      asked('b', 'allChildren', 43),
      asked('a', 'allParents', 25, false),
      asked('b', 'allParents', 25),
      asked('b', 'assets', 24),
      asked('c', 'incomes', 9),
      asked('a', 'incomes', 8, false),
      asked('c', 'assets', 7),
    ]);
    expect(top.map(({ personId, kept, questions }) => [personId, kept, questions.length])).toEqual([
      ['b', true, 3],
      ['a', false, 1],
    ]);
    expect(top[0]?.questions.map(({ question }) => question)).toEqual([
      'allChildren',
      'allParents',
      'assets',
    ]);
    expect(rest.map(({ personId, questions }) => [personId, questions.length])).toEqual([
      ['c', 2],
      ['a', 1],
    ]);
    expect(restCount).toBe(3);
  });

  it('has no rest when the first four are all there is', () => {
    const { top, rest, restCount } = questionGroups([asked('a', 'assets', 2)]);
    expect(top).toHaveLength(1);
    expect(rest).toEqual([]);
    expect(restCount).toBe(0);
  });
});
