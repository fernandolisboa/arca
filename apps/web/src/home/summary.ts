import type { CaseQuestions, CaseView } from '@arca/api-contract/client';
import { menuAreas, type AreaId } from '../navigation.js';
import { nextStep, stages, type NextStep, type Stage } from './next-step.js';

export type StageState = 'done' | 'current' | 'later';

export interface StageMark {
  readonly stage: Stage;
  readonly state: StageState;
}

/** One person's questionnaire: questions answered, "Não sei" included, over those shown. */
export interface PersonProgress {
  readonly personId: string;
  readonly name: string;
  readonly answered: number;
  readonly total: number;
}

/** The areas past the home, in the menu's order: where the home's shortcuts lead. */
export type ShortcutArea = Exclude<AreaId, 'home'>;

/**
 * What every home style shows (ADR-0047), so the three never disagree about facts: the next step,
 * each stage marked done, current or later, and how far each person has got in the questionnaire.
 */
export interface HomeSummary {
  readonly step: NextStep;
  readonly stages: readonly StageMark[];
  readonly people: readonly PersonProgress[];
  readonly shortcuts: readonly ShortcutArea[];
}

const shortcuts = menuAreas
  .map((area) => area.id)
  .filter((id): id is ShortcutArea => id !== 'home');

/**
 * The home summary, from what the case and its questions already return; it counts answers and
 * decides nothing about eligibility. Only the people the viewer keeps are counted: for anyone
 * else the questions carry the viewer's own proposals, not that person's answers (ADR-0045).
 */
export function homeSummary(
  view: CaseView | null,
  questions: CaseQuestions | undefined,
  briefSaved: boolean,
): HomeSummary {
  const step = nextStep(view, questions, briefSaved);
  const current = stages.indexOf(step.stage);
  const names = new Map(view?.people.map((person) => [person.id, person.displayName]));
  const people = (view === null ? [] : (questions?.people ?? []))
    .filter((person) => person.kept)
    .flatMap((person) => {
      const name = names.get(person.personId);
      if (name === undefined) return [];
      const asked = person.steps.flatMap((questionStep) => questionStep.questions);
      return [
        {
          personId: person.personId,
          name,
          answered: asked.filter((question) => question.answer !== undefined).length,
          total: asked.length,
        },
      ];
    });
  return {
    step,
    stages: stages.map((stage, index) => ({
      stage,
      state: index < current ? 'done' : index === current ? 'current' : 'later',
    })),
    people,
    shortcuts,
  };
}
