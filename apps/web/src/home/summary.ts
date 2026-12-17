import type { CaseQuestions, CaseView } from '@arca/api-contract/client';
import { menuAreas, type AreaId } from '../navigation.js';
import { keptAnswers, nextStep, stages, type NextStep, type Stage } from './next-step.js';

export type StageState = 'done' | 'current' | 'later';

export interface StageMark {
  readonly stage: Stage;
  readonly state: StageState;
}

export interface PersonProgress {
  readonly personId: string;
  readonly name: string;
  readonly answered: number;
  readonly total: number;
}

/** The step a home offers: `start` is the family stage before the case exists. */
export type StepKey = Stage | 'start';

export type ShortcutArea = Exclude<AreaId, 'home'>;

/** The areas past the home, in the menu's order: where every home style's shortcuts lead. */
export const homeShortcuts: readonly ShortcutArea[] = menuAreas
  .map((area) => area.id)
  .filter((id): id is ShortcutArea => id !== 'home');

/** What every home style shows (ADR-0047), so the three never disagree about facts. */
export interface HomeSummary {
  readonly step: NextStep;
  readonly stepKey: StepKey;
  /** A case that moved on without a saved brief: telling the story leads (ADR-0043). */
  readonly briefCallLeads: boolean;
  readonly stages: readonly StageMark[];
  /** The current stage's position, from 1. */
  readonly current: number;
  readonly people: readonly PersonProgress[];
}

/**
 * The home summary, from what the case, its questions and the brief already return; it counts
 * answers and decides nothing about eligibility.
 */
export function homeSummary(
  view: CaseView | null,
  questions: CaseQuestions | undefined,
  briefSaved: boolean,
): HomeSummary {
  const step = nextStep(view, questions, briefSaved);
  const current = stages.indexOf(step.stage);
  const names = new Map(view?.people.map((person) => [person.id, person.displayName]));
  const people = view === null ? [] : keptAnswers(questions);
  return {
    step,
    stepKey: view === null ? 'start' : step.stage,
    briefCallLeads: view !== null && step.stage !== 'family' && !briefSaved,
    stages: stages.map((stage, index) => ({
      stage,
      state: index < current ? 'done' : index === current ? 'current' : 'later',
    })),
    current: current + 1,
    people: people.flatMap((person) => {
      const name = names.get(person.personId);
      return name === undefined ? [] : [{ ...person, name }];
    }),
  };
}
