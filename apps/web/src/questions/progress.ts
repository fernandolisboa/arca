import type { CaseQuestions } from '@arca/api-contract/client';

export type AskedQuestion = CaseQuestions['people'][number]['steps'][number]['questions'][number];

/** The questions asked first: those the person's age leaves for later wait apart and never count. */
export const askedFirst = (questions: readonly AskedQuestion[]) =>
  questions.filter(({ later }) => later !== true);

/** Questions answered, "Não sei" included, over those asked first; every count of them is this one. */
export function questionProgress(questions: readonly AskedQuestion[]) {
  const first = askedFirst(questions);
  return {
    answered: first.filter(({ answer }) => answer !== undefined).length,
    total: first.length,
  };
}
