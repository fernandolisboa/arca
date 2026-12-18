import type { CaseQuestions, CaseView } from '@arca/api-contract/client';

/** The case's stages as the home screen lists them, in order. */
export const stages = ['family', 'questions', 'routes'] as const;
export type Stage = (typeof stages)[number];

export interface NextStep {
  /** The stage the family is on; the ones before it are done. */
  readonly stage: Stage;
  /** Guided questions answered so far, "Não sei" included, over all the questions shown. */
  readonly answered: number;
  readonly total: number;
}

/** One kept person's questionnaire: questions answered, "Não sei" included, over those shown. */
export interface PersonAnswers {
  readonly personId: string;
  readonly answered: number;
  readonly total: number;
}

/**
 * The questionnaire of each person the viewer keeps. Anyone else's questions carry the viewer's
 * own proposals, not that person's answers (ADR-0045), so they are left out.
 */
export function keptAnswers(questions: CaseQuestions | undefined): readonly PersonAnswers[] {
  return (questions?.people ?? [])
    .filter((person) => person.kept)
    .map((person) => {
      const asked = person.steps.flatMap((step) => step.questions);
      return {
        personId: person.personId,
        answered: asked.filter((question) => question.answer !== undefined).length,
        total: asked.length,
      };
    });
}

/**
 * Where the family stands, from the case, its guided questions and whether the viewer saved a
 * family brief (ADR-0043): the family is still to tell until the case exists and either the brief
 * is saved or the case has someone besides the viewer (starting the case already answers some questions, so answers do not count); then questions are open until every one is
 * answered, so the routes can be read. Questions not loaded yet, or none shown at all, count as
 * open, so the home never sends someone to the results too early.
 */
export function nextStep(
  view: CaseView | null,
  questions: CaseQuestions | undefined,
  briefSaved: boolean,
): NextStep {
  if (view === null) return { stage: 'family', answered: 0, total: 0 };
  const people = keptAnswers(questions);
  const answered = people.reduce((sum, person) => sum + person.answered, 0);
  const total = people.reduce((sum, person) => sum + person.total, 0);
  if (!briefSaved && view.people.length <= 1) return { stage: 'family', answered, total };
  const done = total > 0 && answered === total;
  return { stage: done ? 'routes' : 'questions', answered, total };
}

/** The part of the day for the greeting, from the device's local hour. */
export function dayPart(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}
