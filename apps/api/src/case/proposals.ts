import type { Transaction } from '@arca/db';
import {
  type KnownCodes,
  type ProposalStatus,
  type QuestionId,
  effectiveAnswers,
  questionIds,
} from '@arca/domain';
import { sql } from 'drizzle-orm';
import { type OwnProposal, questionState } from './questions.js';
import { type CaseRows, type ProposalRow, readCase } from './view.js';

/** The codes an answer may name, from the datasets the API was given. */
export const knownCodes = (
  countries: { readonly countries: readonly string[]; readonly formerCountries: readonly string[] },
  occupations: readonly string[],
  studyFields: readonly string[],
): KnownCodes => ({
  countries: new Set(countries.countries),
  formerCountries: new Set(countries.formerCountries),
  occupations: new Set(occupations),
  studyFields: new Set(studyFields),
});

/** The viewer's case as its answers count; undefined outside a case. A write passes the case it locked. */
export async function readEffectiveCase(
  tx: Transaction,
  accountId: string,
  known: KnownCodes,
  knownCase?: string,
): Promise<CaseRows | undefined> {
  const rows = await readCase(tx, accountId, knownCase);
  return rows === undefined ? undefined : effectiveCase(rows, known);
}

/** The questions the person's keeper saved, as far as the viewer sees their profile. */
export const answeredBy = (rows: CaseRows, personId: string): ReadonlySet<string> =>
  new Set(rows.answered.find((row) => row.personId === personId)?.questionIds);

/**
 * The case's rows as its answers count (ADR-0045): each person's own answers, with the open
 * proposals the viewer sees as initial answers where the keeper has not answered. Every reader
 * that builds a question state or a case snapshot reads these; a write starts from the rows as
 * stored, so a keeper's save never takes another member's answer as their own unasked.
 */
export function effectiveCase(rows: CaseRows, known: KnownCodes): CaseRows {
  if (rows.proposals.length === 0) return rows;
  const people = new Set(rows.people.map(({ id }) => id));
  let { profiles, dependence, finances } = rows;
  const initialAnswers: ProposalRow[] = [];
  for (const { id: personId, financesSeen } of rows.people) {
    const open = rows.proposals.filter((proposal) => proposal.personId === personId);
    if (open.length === 0) continue;
    const merged = effectiveAnswers(questionState(rows, personId), open, {
      known,
      personId,
      people,
      answered: answeredBy(rows, personId),
    });
    if (merged.initial.length === 0) continue;
    const applied = new Set(merged.initial.map(({ id }) => id));
    initialAnswers.push(...open.filter(({ id }) => applied.has(id)));
    const { facts, dependsOn } = merged.state;
    const others = <Row extends { readonly personId: string }>(list: readonly Row[]) =>
      list.filter((row) => row.personId !== personId);
    profiles = [...others(profiles), { personId, facts, dependenceAnswered: dependsOn !== null }];
    dependence = [
      ...others(dependence),
      ...(dependsOn ?? []).map((dependsOnId) => ({ personId, dependsOnId })),
    ];
    if (merged.state.finances !== undefined) {
      // Finances the viewer does not see show no asset, so none can be recorded in full for them.
      finances = [
        ...others(finances),
        {
          personId,
          ...merged.state.finances,
          ...(financesSeen ? {} : { assetsRecordedInFull: false }),
        },
      ];
    }
  }
  return { ...rows, profiles, dependence, finances, initialAnswers };
}

/**
 * The viewer's latest proposal on each question of the people of the case they do not keep, open
 * or closed, so they see where each stands (ADR-0045). Row-level security shows them only their own.
 */
export async function readOwnProposals(
  tx: Transaction,
  rows: CaseRows,
  accountId: string,
): Promise<readonly OwnProposal[]> {
  const found = await tx.execute<{
    id: string;
    person_id: string;
    question_id: string;
    answer: { answer: unknown };
    status: ProposalStatus;
  }>(sql`
    SELECT DISTINCT ON (person_id, question_id) id, person_id, question_id, answer, status
      FROM cases.answer_proposal
     WHERE case_id = ${rows.caseId} AND author_account_id = ${accountId}
     ORDER BY person_id, question_id, created_at DESC, id DESC`);
  const others = new Set(rows.people.filter((row) => !row.keptByMe).map(({ id }) => id));
  const asked = new Set<string>(questionIds);
  return found.rows.flatMap((row) =>
    others.has(row.person_id) && asked.has(row.question_id)
      ? [
          {
            id: row.id,
            personId: row.person_id,
            questionId: row.question_id as QuestionId,
            answer: row.answer.answer,
            status: row.status,
          },
        ]
      : [],
  );
}
