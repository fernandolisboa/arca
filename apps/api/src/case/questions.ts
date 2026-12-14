import type { CaseQuestions } from '@arca/api-contract/routes';
import {
  type QuestionState,
  answerOf,
  proposable,
  questionFlow,
  questionSteps,
  relatedBy,
} from '@arca/domain';
import type { PinnedCountries } from '@arca/knowledge';
import { type CaseRows, withVisibleBusinesses } from './view.js';

/** What the guided questions read of one person the viewer sees (spec 0007, R4). */
export function questionState(rows: CaseRows, personId: string): QuestionState {
  const profile = rows.profiles.find((row) => row.personId === personId);
  const finances = rows.finances.find((row) => row.personId === personId);
  return {
    facts: profile?.facts ?? {},
    dependsOn:
      profile?.dependenceAnswered === true
        ? rows.dependence.filter((row) => row.personId === personId).map((row) => row.dependsOnId)
        : null,
    finances:
      finances === undefined
        ? undefined
        : {
            ...(finances.incomes === undefined ? {} : { incomes: finances.incomes }),
            assetsRecordedInFull: finances.assetsRecordedInFull,
          },
    assets: rows.owners.flatMap((owner) => {
      if (owner.personId !== personId || !owner.confirmed) return [];
      const found = rows.assets.find(({ id }) => id === owner.assetId);
      if (found === undefined) return [];
      const { id, ...asset } = found;
      return [{ id, asset, share: owner.share }];
    }),
    relationships: rows.relationships.flatMap(({ id, ...relationship }) =>
      relationship.from === personId || relationship.to === personId ? [{ id, relationship }] : [],
    ),
  };
}

export function caseQuestions(
  rows: CaseRows,
  countries: PinnedCountries,
  classifications: {
    readonly occupations: readonly string[];
    readonly studyFields: readonly string[];
  },
): CaseQuestions {
  const personOf = new Map(
    rows.people.flatMap(({ id, accountId }) => (accountId === null ? [] : [[accountId, id]])),
  );
  return {
    people: rows.people.map((person) => {
      const stored = questionState(rows, person.id);
      const state = person.keptByMe
        ? stored
        : { ...stored, facts: withVisibleBusinesses(rows, person.id, stored.facts) };
      const answeredBy = new Map(
        rows.initialAnswers
          .filter(({ personId }) => personId === person.id)
          .map(({ questionId, author }) => [questionId, personOf.get(author)]),
      );
      return {
        personId: person.id,
        kept: person.keptByMe,
        steps: questionSteps.flatMap((step) => {
          const questions = questionFlow
            .filter((question) => question.step === step)
            .filter((question) => person.keptByMe || proposable(question))
            .map((question) => {
              const answer = answerOf(question, state);
              const by = answeredBy.get(question.id);
              return {
                id: question.id,
                ...(answer === undefined ? {} : { answer }),
                ...(question.target.kind === 'marker'
                  ? { related: relatedBy(person.id, question.target.marker, state.relationships) }
                  : {}),
                ...(by === undefined ? {} : { answeredBy: by }),
              };
            });
          return questions.length === 0 ? [] : [{ id: step, questions }];
        }),
      };
    }),
    countries: [...countries.countries],
    formerCountries: [...countries.formerCountries],
    occupations: [...classifications.occupations],
    studyFields: [...classifications.studyFields],
  };
}
