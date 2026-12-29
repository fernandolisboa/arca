import type { CaseEvaluations } from '@arca/api-contract/client';

export type DecisiveQuestion = CaseEvaluations['questions'][number];

/** One person's questions; whoever keeps the person is the same for all of them. */
export interface PersonQuestions {
  readonly personId: string;
  readonly kept: boolean;
  readonly questions: readonly DecisiveQuestion[];
}

/** How many questions the results screen shows before the rest, so the routes stay in view. */
export const topQuestionCount = 4;

/** The questions by person, each person where their most decisive question stood. */
function byPerson(questions: readonly DecisiveQuestion[]): readonly PersonQuestions[] {
  return [...Map.groupBy(questions, ({ personId }) => personId)].map(([personId, own]) => ({
    personId,
    kept: own.some(({ kept }) => kept),
    questions: own,
  }));
}

/** The few questions that change most results, and the rest, from a list in that order. */
export function questionGroups(questions: readonly DecisiveQuestion[]) {
  const rest = questions.slice(topQuestionCount);
  return {
    top: byPerson(questions.slice(0, topQuestionCount)),
    rest: byPerson(rest),
    restCount: rest.length,
  };
}
