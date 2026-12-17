import type { CaseQuestions, CaseView } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { homeShortcuts, homeSummary } from '../src/home/summary.js';

/** Synthetic IDs and names only. */
const me = '00000000-0000-4000-8000-000000000001';
const child = '00000000-0000-4000-8000-000000000002';
const spouse = '00000000-0000-4000-8000-000000000003';

const person = (id: string, displayName: string) =>
  ({ id, displayName }) as unknown as CaseView['people'][number];
const view: CaseView = {
  caseId: '00000000-0000-4000-8000-0000000000c1',
  me,
  people: [person(me, 'Ana'), person(child, 'Bia'), person(spouse, 'Caio')],
  relationships: [],
  assets: [],
};

type Question = CaseQuestions['people'][number]['steps'][number]['questions'][number];
const open: Question = { id: 'birthDate' };
const answered: Question = { id: 'citizenships', answer: ['BR'] };
const unknown: Question = { id: 'residenceCountry', answer: null };

function questions(
  ...people: { readonly id: string; readonly kept: boolean; readonly asked: readonly Question[] }[]
): CaseQuestions {
  return {
    people: people.map(({ id, kept, asked }) => ({
      personId: id,
      kept,
      steps: [
        { id: 'basics', questions: asked.slice(0, 1) },
        { id: 'studies', questions: asked.slice(1) },
      ],
    })),
    countries: [],
    formerCountries: [],
    occupations: [],
    studyFields: [],
  };
}

describe('homeSummary', () => {
  it.each([
    {
      name: 'no case yet',
      caseView: null,
      asked: undefined,
      briefSaved: false,
      stepKey: 'start',
      briefCallLeads: false,
      stages: ['current', 'later', 'later'],
      people: [],
    },
    {
      name: 'no case, with questions still cached from one',
      caseView: null,
      asked: questions({ id: me, kept: true, asked: [answered, open] }),
      briefSaved: false,
      stepKey: 'start',
      briefCallLeads: false,
      stages: ['current', 'later', 'later'],
      people: [],
    },
    {
      name: 'a case where nobody answered',
      caseView: view,
      asked: questions(
        { id: me, kept: true, asked: [open, open] },
        { id: child, kept: true, asked: [open] },
      ),
      briefSaved: true,
      stepKey: 'questions',
      briefCallLeads: false,
      stages: ['done', 'current', 'later'],
      people: [
        { personId: me, name: 'Ana', answered: 0, total: 2 },
        { personId: child, name: 'Bia', answered: 0, total: 1 },
      ],
    },
    {
      name: 'some answered, across steps, "Não sei" included',
      caseView: view,
      asked: questions(
        { id: me, kept: true, asked: [answered, unknown, open] },
        { id: child, kept: true, asked: [open, answered] },
      ),
      briefSaved: false,
      stepKey: 'questions',
      briefCallLeads: true,
      stages: ['done', 'current', 'later'],
      people: [
        { personId: me, name: 'Ana', answered: 2, total: 3 },
        { personId: child, name: 'Bia', answered: 1, total: 2 },
      ],
    },
    {
      name: 'every question answered: the stages before the routes are done',
      caseView: view,
      asked: questions(
        { id: me, kept: true, asked: [answered, unknown] },
        { id: child, kept: true, asked: [answered] },
      ),
      briefSaved: true,
      stepKey: 'routes',
      briefCallLeads: false,
      stages: ['done', 'done', 'current'],
      people: [
        { personId: me, name: 'Ana', answered: 2, total: 2 },
        { personId: child, name: 'Bia', answered: 1, total: 1 },
      ],
    },
    {
      name: 'someone the viewer does not keep is left out, proposals and all',
      caseView: view,
      asked: questions(
        { id: me, kept: true, asked: [answered] },
        { id: spouse, kept: false, asked: [answered, open] },
      ),
      briefSaved: true,
      stepKey: 'routes',
      briefCallLeads: false,
      stages: ['done', 'done', 'current'],
      people: [{ personId: me, name: 'Ana', answered: 1, total: 1 }],
    },
  ])('$name', ({ caseView, asked, briefSaved, stepKey, briefCallLeads, stages, people }) => {
    const summary = homeSummary(caseView, asked, briefSaved);
    expect(summary.stepKey).toBe(stepKey);
    expect(summary.briefCallLeads).toBe(briefCallLeads);
    expect(summary.stages).toEqual(
      ['family', 'questions', 'routes'].map((stage, index) => ({ stage, state: stages[index] })),
    );
    expect(summary.current).toBe(stages.indexOf('current') + 1);
    expect(summary.people).toEqual(people);
  });

  it('keeps the next step the stages come from', () => {
    const asked = questions({ id: me, kept: true, asked: [answered, open] });
    expect(homeSummary(view, asked, true).step).toEqual({
      stage: 'questions',
      answered: 1,
      total: 2,
    });
  });

  it("leads the shortcuts to every area past the home, in the menu's order", () => {
    expect(homeShortcuts).toEqual(['family', 'destinations', 'plan', 'vault']);
  });
});
