import type { CaseView } from '@arca/api-contract/routes';
import { lockKey, type Transaction } from '@arca/db';
import {
  type QuestionId,
  type ShareScope,
  questionFlow,
  questionIds,
  type StoredProfile,
  type VisibleCaseRows,
  ownsBusiness,
  storedAssetSchema,
  storedFinancesSchema,
  storedProfileFactsSchema,
  storedRelationshipSchema,
} from '@arca/domain';
import { type SQL, sql } from 'drizzle-orm';

/** A person as the viewer sees them, with what only the case's members see. */
export interface CasePersonRow {
  readonly id: string;
  readonly displayName: string;
  readonly caseMember: boolean;
  readonly accountId: string | null;
  readonly keptByMe: boolean;
  readonly keeperAccountId: string;
  /** Whether the viewer sees the person's finances: they keep the person, or hold that share. */
  readonly financesSeen: boolean;
}

/** An open answer proposal the viewer sees: their own, or one for a person they keep (ADR-0045). */
export interface ProposalRow {
  readonly id: string;
  readonly personId: string;
  readonly questionId: QuestionId;
  readonly author: string;
  readonly answer: unknown;
  readonly proposedAt: string;
}

/** Everything of the case the viewer sees, under row-level security (spec 0007, R1). */
export interface CaseRows extends Omit<VisibleCaseRows, 'people' | 'relationships'> {
  readonly caseId: string;
  readonly people: readonly CasePersonRow[];
  readonly relationships: readonly ({
    readonly id: string;
  } & VisibleCaseRows['relationships'][number])[];
  readonly shares: readonly {
    readonly personId: string;
    readonly accountId: string;
    readonly scope: ShareScope;
  }[];
  readonly proposals: readonly ProposalRow[];
  /** The questions each person's keeper saved, for the profiles the viewer sees (ADR-0045). */
  readonly answered: readonly {
    readonly personId: string;
    readonly questionIds: readonly string[];
  }[];
  /**
   * The proposals that count as an initial answer, once `effectiveCase` merged them; none in the
   * rows as stored.
   */
  readonly initialAnswers: readonly ProposalRow[];
}

export const financeQuestions = new Set<string>(
  questionFlow
    .filter(({ target }) => ['incomes', 'assetsMarker', 'assets'].includes(target.kind))
    .map(({ id }) => id),
);

/** The key the empty-case cleanup and the definer functions lock: a case's writes run one at a time. */
export const lockCase = (tx: Transaction, caseId: string) =>
  lockKey(tx, `cases.case_file:${caseId}`);

/** The viewer's case, or undefined outside one. */
export const memberCase = async (tx: Transaction, accountId: string) =>
  (
    await tx.execute<{ case_id: string }>(
      sql`SELECT case_id FROM cases.member WHERE account_id = ${accountId}`,
    )
  ).rows[0]?.case_id;

/** The viewer's case's rows, as the viewer sees them; undefined outside a case. A write passes the case it locked. */
export async function readCase(
  tx: Transaction,
  accountId: string,
  knownCase?: string,
): Promise<CaseRows | undefined> {
  const caseId = knownCase ?? (await memberCase(tx, accountId));
  if (caseId === undefined) return undefined;
  const ofCase = sql`person_id IN (SELECT id FROM cases.person WHERE case_id = ${caseId})`;
  const rows = async <Row>(query: SQL) =>
    (await tx.execute<Record<string, unknown>>(query)).rows as Row[];
  // One after another: a transaction's client runs one query at a time anyway.
  const people = await rows<{
    id: string;
    display_name: string;
    case_member: boolean;
    account_id: string | null;
    kept: boolean;
    keeper_account_id: string;
  }>(sql`
    SELECT id, display_name, case_member, account_id, keeper_account_id = ${accountId} AS kept,
           keeper_account_id
      FROM cases.person WHERE case_id = ${caseId} ORDER BY created_at, id`);
  const profiles = await rows<{
    person_id: string;
    facts: unknown;
    dependence_answered: boolean;
    answered_questions: string[];
  }>(sql`
    SELECT person_id, facts, dependence_answered, answered_questions
      FROM cases.person_profile WHERE ${ofCase}`);
  const dependence = await rows<{ person_id: string; depends_on_id: string }>(sql`
    SELECT person_id, depends_on_id FROM cases.dependence
     WHERE case_id = ${caseId} ORDER BY person_id, depends_on_id`);
  const finances = await rows<{
    person_id: string;
    incomes: unknown;
    assets_recorded_in_full: boolean;
  }>(sql`
    SELECT person_id, incomes, assets_recorded_in_full FROM cases.person_finances
     WHERE ${ofCase}`);
  const relationships = await rows<{
    id: string;
    kind: string;
    from: string;
    to: string;
    details: unknown;
  }>(sql`
    SELECT id, kind, from_person_id AS from, to_person_id AS to, details
      FROM cases.relationship WHERE case_id = ${caseId} ORDER BY created_at, id`);
  const assets = await rows<{
    id: string;
    kind: string;
    amount: string;
    currency: string;
    valued_at: string;
    liquid: boolean | null;
    sold: string | null;
    country: string | null;
    operating_since: string | null;
    employees: number | null;
  }>(sql`
    SELECT id, kind, value_amount::text AS amount, value_currency AS currency,
           valued_at::text AS valued_at, liquid, sold, country, operating_since, employees
      FROM cases.asset WHERE case_id = ${caseId} ORDER BY created_at, id`);
  const owners = await rows<{
    asset_id: string;
    person_id: string;
    share: string;
    confirmed: boolean;
  }>(sql`
    SELECT asset_id, person_id, share::text AS share, confirmed FROM cases.asset_owner
     WHERE case_id = ${caseId} ORDER BY created_at, person_id`);
  const shares = await rows<{
    person_id: string;
    grantee_account_id: string;
    scope: ShareScope;
  }>(sql`
    SELECT person_id, grantee_account_id, scope FROM cases.share
     WHERE case_id = ${caseId} ORDER BY person_id, scope, grantee_account_id`);
  // A proposal by the person's own keeper, left from before a hand-over, answers nothing.
  const proposals = await rows<{
    id: string;
    person_id: string;
    question_id: string;
    author_account_id: string;
    answer: { answer: unknown };
    created_at: string;
  }>(sql`
    SELECT p.id, p.person_id, p.question_id, p.author_account_id, p.answer,
           to_json(p.created_at)#>>'{}' AS created_at
      FROM cases.answer_proposal p JOIN cases.person ON cases.person.id = p.person_id
     WHERE p.case_id = ${caseId} AND p.status = 'open'
       AND p.author_account_id <> cases.person.keeper_account_id
     ORDER BY p.created_at, p.id`);
  const asked = new Set<string>(questionIds);
  const financesSeen = new Set([
    ...people.filter((row) => row.kept).map((row) => row.id),
    ...shares
      .filter((row) => row.grantee_account_id === accountId && row.scope === 'finances')
      .map((row) => row.person_id),
  ]);
  return {
    caseId,
    people: people.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      caseMember: row.case_member,
      accountId: row.account_id,
      keptByMe: row.kept,
      keeperAccountId: row.keeper_account_id,
      financesSeen: financesSeen.has(row.id),
    })),
    profiles: profiles.map((row) => ({
      personId: row.person_id,
      facts: storedProfileFactsSchema.parse(row.facts),
      dependenceAnswered: row.dependence_answered,
    })),
    dependence: dependence.map((row) => ({
      personId: row.person_id,
      dependsOnId: row.depends_on_id,
    })),
    finances: finances.map((row) => ({
      personId: row.person_id,
      ...storedFinancesSchema.parse({
        ...(row.incomes === null ? {} : { incomes: row.incomes }),
        assetsRecordedInFull: row.assets_recorded_in_full,
      }),
    })),
    relationships: relationships.map(({ id, ...edge }) => ({
      id,
      ...storedRelationshipSchema.parse(edge),
    })),
    assets: assets.map((row) => ({
      id: row.id,
      ...storedAssetSchema.parse({
        kind: row.kind,
        value: { amount: Number(row.amount), currency: row.currency },
        valuedAt: row.valued_at,
        ...(row.liquid === null ? {} : { liquid: row.liquid }),
        ...(row.sold === null ? {} : { sold: row.sold }),
        ...(row.country === null ? {} : { country: row.country }),
        ...(row.operating_since === null ? {} : { operatingSince: row.operating_since }),
        ...(row.employees === null ? {} : { employees: row.employees }),
      }),
    })),
    owners: owners.map((row) => ({
      assetId: row.asset_id,
      personId: row.person_id,
      share: row.share,
      confirmed: row.confirmed,
    })),
    shares: shares.map((row) => ({
      personId: row.person_id,
      accountId: row.grantee_account_id,
      scope: row.scope,
    })),
    // A question the flow no longer asks fails closed.
    proposals: proposals.flatMap((row) =>
      asked.has(row.question_id)
        ? [
            {
              id: row.id,
              personId: row.person_id,
              questionId: row.question_id as QuestionId,
              author: row.author_account_id,
              answer: row.answer.answer,
              proposedAt: row.created_at,
            },
          ]
        : [],
    ),
    // Which finance questions the keeper saved is theirs to share with the finances.
    answered: profiles.map((row) => ({
      personId: row.person_id,
      questionIds: financesSeen.has(row.person_id)
        ? row.answered_questions
        : row.answered_questions.filter((id) => !financeQuestions.has(id)),
    })),
    initialAnswers: [],
  };
}

/** The scopes of a person's data shared with the account, as the share rows say. */
export const sharedWith = (rows: CaseRows, accountId: string, personId: string) =>
  rows.shares
    .filter((row) => row.personId === personId && row.accountId === accountId)
    .map((row) => row.scope);

/**
 * A profile shown to someone other than its keeper: a work period names its business only while
 * the viewer sees the person own it, so the profile share alone reveals no asset (ADR-0036).
 */
export function withVisibleBusinesses(
  rows: CaseRows,
  personId: string,
  facts: StoredProfile['facts'],
): StoredProfile['facts'] {
  if (facts.workPeriods === undefined) return facts;
  return {
    ...facts,
    workPeriods: facts.workPeriods.map(({ business, ...period }) =>
      business !== undefined && ownsBusiness(rows, personId, business)
        ? { ...period, business }
        : period,
    ),
  };
}

/** The case as the viewer sees it: what they see, and what they may change (spec 0007, R3). */
/**
 * The case as the viewer sees it. `initial` names the open proposals that count as an initial
 * answer (`effectiveCase`): they wait for no decision, so they are not counted as waiting.
 */
export function caseView(
  rows: CaseRows,
  accountId: string,
  initial: ReadonlySet<string> = new Set(),
): CaseView {
  const kept = new Set(rows.people.filter((person) => person.keptByMe).map(({ id }) => id));
  const me = rows.people.find((person) => person.accountId === accountId);
  if (me === undefined) throw new Error("A member's own person is missing from their case");
  const grantees = (personId: string, scope: ShareScope) =>
    rows.shares
      .filter((row) => row.personId === personId && row.scope === scope)
      .map((row) => row.accountId);
  return {
    caseId: rows.caseId,
    me: me.id,
    people: rows.people.map((person) => {
      const profile = rows.profiles.find((row) => row.personId === person.id);
      const finances = rows.finances.find((row) => row.personId === person.id);
      return {
        id: person.id,
        displayName: person.displayName,
        caseMember: person.caseMember,
        accountId: person.accountId,
        keptByMe: person.keptByMe,
        profile:
          profile === undefined
            ? null
            : {
                facts: kept.has(person.id)
                  ? profile.facts
                  : withVisibleBusinesses(rows, person.id, profile.facts),
                dependsOn: profile.dependenceAnswered
                  ? rows.dependence
                      .filter((row) => row.personId === person.id)
                      .map((row) => row.dependsOnId)
                  : null,
              },
        finances:
          finances === undefined
            ? null
            : {
                ...(finances.incomes === undefined ? {} : { incomes: finances.incomes }),
                assetsRecordedInFull: finances.assetsRecordedInFull,
              },
        shares: person.keptByMe
          ? {
              profile: grantees(person.id, 'profile'),
              finances: grantees(person.id, 'finances'),
              checklist: grantees(person.id, 'checklist'),
            }
          : null,
        sharedWithMe: person.keptByMe ? [] : sharedWith(rows, accountId, person.id),
        proposalsWaiting: person.keptByMe
          ? rows.proposals.filter(
              (proposal) => proposal.personId === person.id && !initial.has(proposal.id),
            ).length
          : 0,
      };
    }),
    relationships: rows.relationships.map(({ id, ...relationship }) => ({
      id,
      editable: kept.has(relationship.from) || kept.has(relationship.to),
      relationship,
    })),
    assets: rows.assets.map(({ id, ...asset }) => {
      const owners = rows.owners.filter((owner) => owner.assetId === id);
      return {
        id,
        editable: owners.some((owner) => owner.confirmed && kept.has(owner.personId)),
        asset,
        owners: owners.map(({ personId, share, confirmed }) => ({ personId, share, confirmed })),
      };
    }),
  };
}
