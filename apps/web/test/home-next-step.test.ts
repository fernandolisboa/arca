import type { CaseQuestions, CaseView } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { homeClock } from '../src/home/greeting.js';
import { dayPart, nextStep } from '../src/home/next-step.js';

/** Synthetic IDs only. */
const me = '00000000-0000-4000-8000-000000000001';
const child = '00000000-0000-4000-8000-000000000002';

/** Only the ID matters to the stage. */
const person = (id: string) => ({ id }) as unknown as CaseView['people'][number];
const alone: CaseView = {
  caseId: '00000000-0000-4000-8000-0000000000c1',
  me,
  people: [person(me)],
  relationships: [],
  assets: [],
};
const view: CaseView = { ...alone, people: [person(me), person(child)] };

type Question = CaseQuestions['people'][number]['steps'][number]['questions'][number];

function questionsWith(...people: (readonly Question[])[]): CaseQuestions {
  return {
    people: people.map((questions, index) => ({
      personId: index === 0 ? me : child,
      kept: true,
      steps: [{ id: 'basics', questions: [...questions] }],
    })),
    countries: [],
    formerCountries: [],
    occupations: [],
    studyFields: [],
  };
}

const open: Question = { id: 'birthDate' };
const answered: Question = { id: 'citizenships', answer: ['BR'] };
const unknown: Question = { id: 'residenceCountry', answer: null };

describe('nextStep', () => {
  it.each([
    ['no case yet', null, undefined, false, { stage: 'family', answered: 0, total: 0 }],
    [
      'a case with only the viewer and no brief, even with answers',
      alone,
      questionsWith([answered, open]),
      false,
      { stage: 'family', answered: 1, total: 2 },
    ],
    [
      'a saved brief, even with only the viewer',
      alone,
      questionsWith([answered, open]),
      true,
      { stage: 'questions', answered: 1, total: 2 },
    ],
    [
      'questions still loading',
      view,
      undefined,
      false,
      { stage: 'questions', answered: 0, total: 0 },
    ],
    [
      'no questions shown yet',
      view,
      questionsWith(),
      false,
      { stage: 'questions', answered: 0, total: 0 },
    ],
    [
      'some questions open across people',
      view,
      questionsWith([answered, open], [unknown, open]),
      false,
      { stage: 'questions', answered: 2, total: 4 },
    ],
    [
      'every question answered, "Não sei" included',
      view,
      questionsWith([answered], [unknown]),
      true,
      { stage: 'routes', answered: 2, total: 2 },
    ],
  ] as const)('%s', (_name, caseView, questions, briefSaved, expected) => {
    expect(nextStep(caseView, questions, briefSaved)).toEqual(expected);
  });
});

describe('dayPart', () => {
  it.each([
    [0, 'evening'],
    [4, 'evening'],
    [5, 'morning'],
    [11, 'morning'],
    [12, 'afternoon'],
    [17, 'afternoon'],
    [18, 'evening'],
    [23, 'evening'],
  ] as const)('%i h is %s', (hour, part) => {
    expect(dayPart(hour)).toBe(part);
  });
});

describe('homeClock', () => {
  it('is night exactly when the greeting says good night, so the scene shows the moon', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const clock = homeClock(new Date(2026, 11, 29, hour));
      expect(clock.part).toBe(dayPart(hour));
      expect(clock.night).toBe(hour >= 18 || hour < 5);
    }
  });
});
