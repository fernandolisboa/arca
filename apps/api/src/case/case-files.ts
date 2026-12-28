import type {
  AddCaseMemberRequest,
  AnswerCaseQuestionsRequest,
  AuditEventCode,
  CasePlayback,
  CaseQuestions,
  CaseView,
  FamilyBrief,
  FeudoImportPreview,
  HandOverCasePersonRequest,
  ReportRuleRequest,
  SetChecklistMarkRequest,
  WriteComparisonPreferencesRequest,
  WriteFamilyPlanRequest,
} from '@arca/api-contract/routes';
import { maxChecklistMarks } from '@arca/api-contract/routes';
import type {
  AddCaseAssetRequest,
  AddCasePersonRequest,
  CaseAssetOwnerReference,
  ReplaceCaseSharesRequest,
  SetCaseAssetOwnerRequest,
  UpdateCaseAssetRequest,
  UpdateCasePersonRequest,
  WriteCaseFinancesRequest,
  WriteCaseProfileRequest,
} from '@arca/api-contract/routes';
import { withIdentity, type Database, type Transaction } from '@arca/db';
import {
  type CalendarDate,
  type ComparisonCatalog,
  type ComparisonPreferences,
  type DecisionStates,
  type DocumentGuideEntry,
  type FeudoConfirmation,
  type FeudoFigures,
  type HeldAsset,
  type KnownCodes,
  type RatingSuggestions,
  type RegionSuggestions,
  type RouteCatalog,
  type StoredFinances,
  type StoredProfile,
  applyAnswers,
  planFeudoImport,
  previewFeudoImport,
  type QuestionState,
  answerOf,
  answerReadsAs,
  emptyQuestionState,
  keeperAnswered,
  proposalFits,
  proposable,
  proposalKept,
  readsAsNoAnswer,
  type Question,
  type QuestionId,
  classifiedCodesKnown,
  comparedCountries,
  comparisonPreferencesSchema,
  heldAssetChanges,
  ownsBusiness,
  maxCaseMembers,
  maxCasePeople,
  nextPreferences,
  noPreferences,
  maxCaseRelationships,
  type ShareScope,
  type StoredAsset,
  type StoredRelationship,
  type MarkState,
  parseCalendarDate,
  selectRouteVersion,
  shareScopes,
  questionFlow,
  validCaseStructure,
  type RecognitionHolders,
  type RecognitionTrackView,
} from '@arca/domain';
import type { PinnedCountries, RuleTexts } from '@arca/knowledge';
import { randomBytes } from 'node:crypto';
import { type SQL, sql } from 'drizzle-orm';
import { textArray } from '../sql-arrays.js';
import type { z } from 'zod';
import type { AuditLog, AuditRecord } from '../audit/log.js';
import { fileUnderCountry, lockOwnDocuments } from '../vault/documents.js';
import {
  type DestinationComparisonView,
  type EvaluatedAsOf,
  destinationComparison,
} from './comparison.js';
import { answeredBy, knownCodes, readEffectiveCase, readOwnProposals } from './proposals.js';
import { caseQuestions, questionState } from './questions.js';
import { type CaseEvaluationsView, caseEvaluations } from './evaluations.js';
import { type RouteDocumentsView, type SeenMark, caseRouteDocuments } from './route-documents.js';
import { caseRecognitionHolders } from './recognition.js';
import { casePlayback } from './playback.js';
import { importRevision, readFeudoLinks, saveFeudoLinks } from './feudo-links.js';
import { deleteBrief, readBrief, saveBrief } from './brief.js';
import {
  type FamilyPlanView,
  familyPlan,
  planFitsCase,
  planRevision,
  readPlan,
  savePlan,
} from './plan.js';
import {
  type CasePersonRow,
  type CaseRows,
  caseView,
  lockCase,
  memberCase,
  readCase,
} from './view.js';

/** Why a write was refused; each answers one status, and says nothing of a hidden row. */
export type CaseRefusal = 'not_found' | 'case_exists' | 'case_limit' | 'case_invalid';

export type CaseWritten =
  | { readonly ok: true; readonly view: CaseView }
  | {
      readonly ok: false;
      readonly reason: CaseRefusal;
    };

/** A plan write's answer: the plan evaluated, or why it was refused. */
export type PlanWritten =
  | { readonly ok: true; readonly view: FamilyPlanView }
  | { readonly ok: false; readonly reason: 'not_found' | 'case_invalid' | 'plan_changed' };

/** A comparison write's answer: the recomputed comparison, or why it was refused. */
export type ComparisonWritten =
  | { readonly ok: true; readonly view: DestinationComparisonView }
  | { readonly ok: false; readonly reason: 'not_found' | 'case_invalid' };

type Request<Schema extends z.ZodType> = z.infer<Schema>;

/**
 * The family's case (spec 0007, R1 to R3), on the app_api pool under the account's identity, so
 * row-level security decides what each account sees and writes. Every write takes the case's
 * transaction lock first, so its checks and the limits hold against concurrent writes, and
 * answers the case as the account now sees it.
 */
export interface CaseFiles {
  readonly view: (accountId: string) => Promise<CaseView | null>;
  readonly create: (accountId: string, displayName: string) => Promise<CaseWritten>;
  readonly addPerson: (
    accountId: string,
    request: Request<typeof AddCasePersonRequest>,
  ) => Promise<CaseWritten>;
  readonly updatePerson: (
    accountId: string,
    request: Request<typeof UpdateCasePersonRequest>,
  ) => Promise<CaseWritten>;
  readonly removePerson: (accountId: string, personId: string) => Promise<CaseWritten>;
  readonly handOver: (
    accountId: string,
    request: HandOverCasePersonRequest,
  ) => Promise<CaseWritten>;
  /** Adds an account linked to the viewer; answers the case unchanged when it is already in it. */
  readonly addMember: (accountId: string, request: AddCaseMemberRequest) => Promise<CaseWritten>;
  readonly writeProfile: (
    accountId: string,
    request: Request<typeof WriteCaseProfileRequest>,
  ) => Promise<CaseWritten>;
  readonly writeFinances: (
    accountId: string,
    request: Request<typeof WriteCaseFinancesRequest>,
  ) => Promise<CaseWritten>;
  readonly replaceShares: (
    accountId: string,
    request: Request<typeof ReplaceCaseSharesRequest>,
  ) => Promise<CaseWritten>;
  readonly addRelationship: (
    accountId: string,
    relationship: StoredRelationship,
  ) => Promise<CaseWritten>;
  readonly removeRelationship: (accountId: string, relationshipId: string) => Promise<CaseWritten>;
  readonly addAsset: (
    accountId: string,
    request: Request<typeof AddCaseAssetRequest>,
  ) => Promise<CaseWritten>;
  readonly updateAsset: (
    accountId: string,
    request: Request<typeof UpdateCaseAssetRequest>,
  ) => Promise<CaseWritten>;
  readonly removeAsset: (accountId: string, assetId: string) => Promise<CaseWritten>;
  readonly setOwner: (
    accountId: string,
    request: Request<typeof SetCaseAssetOwnerRequest>,
  ) => Promise<CaseWritten>;
  readonly confirmOwner: (
    accountId: string,
    request: Request<typeof CaseAssetOwnerReference>,
  ) => Promise<CaseWritten>;
  readonly removeOwner: (
    accountId: string,
    request: Request<typeof CaseAssetOwnerReference>,
  ) => Promise<CaseWritten>;
  /** The guided questions of the people the account keeps; null outside a case. */
  readonly questions: (accountId: string) => Promise<CaseQuestions | null>;
  /** The case read back as sentences; null outside a case. */
  readonly playback: (accountId: string) => Promise<CasePlayback | null>;
  /** Every route for each member as principal, from what the viewer sees; null outside a case. */
  readonly evaluations: (accountId: string) => Promise<CaseEvaluationsView | null>;
  /**
   * One route's document checklist for a member as principal, from what the viewer sees; null
   * outside a case or for a principal who is not a member.
   */
  readonly routeDocuments: (
    accountId: string,
    routeId: string,
    principalId: string,
  ) => Promise<RouteDocumentsView | null>;
  /**
   * The people of the case each recognition track concerns (ADR-0041), from what the viewer sees;
   * null outside a case.
   */
  readonly recognitionHolders: (
    accountId: string,
    tracks: readonly RecognitionTrackView[],
  ) => Promise<RecognitionHolders[] | null>;
  /**
   * Sets or clears the viewer's mark on a route's document item for a person they keep (spec
   * #519); linking one of their own confirmed vault documents also files it under the route's
   * country. `not_found` outside a case, for a person the viewer does not keep, a route with no
   * active version in effect or a document that is not theirs; `case_limit` past
   * `maxChecklistMarks` on the person's route.
   */
  readonly setMark: (
    accountId: string,
    request: SetChecklistMarkRequest,
  ) => Promise<'set' | 'not_found' | 'case_limit'>;
  /**
   * Reports a requirement of the viewer's own evaluation as possibly wrong (R8); `not_found` when
   * the viewer is in no case or the evaluation holds no such requirement.
   */
  readonly reportRule: (
    accountId: string,
    request: ReportRuleRequest,
  ) => Promise<'reported' | 'not_found'>;
  readonly answerQuestions: (
    accountId: string,
    request: AnswerCaseQuestionsRequest,
  ) => Promise<CaseWritten>;
  /**
   * The lines of a Feudo summary matched against the viewer's own finances, saving nothing
   * (ADR-0048); null outside a case.
   */
  readonly previewFeudo: (
    accountId: string,
    figures: FeudoFigures,
  ) => Promise<FeudoImportPreview | null>;
  /**
   * Saves the confirmed lines on the viewer's own person; `case_invalid` when the finances changed
   * since the preview or a line names what the file does not hold.
   */
  readonly importFeudo: (
    accountId: string,
    confirmation: FeudoConfirmation,
  ) => Promise<CaseWritten>;
  /** Makes another member's open proposal the kept person's answer (ADR-0045). */
  readonly acceptProposal: (accountId: string, proposalId: string) => Promise<CaseWritten>;
  /** Declines another member's open proposal for a kept person; their answer stays. */
  readonly declineProposal: (accountId: string, proposalId: string) => Promise<CaseWritten>;
  /** Deletes the viewer's own open proposal. */
  readonly withdrawProposal: (accountId: string, proposalId: string) => Promise<CaseWritten>;
  /** The viewer's destination comparison (ADR-0026); null outside a case. */
  readonly comparison: (accountId: string) => Promise<DestinationComparisonView | null>;
  /**
   * Replaces the viewer's comparison preferences and answers the comparison they give;
   * `case_invalid` for an own criterion ID the viewer does not have.
   */
  readonly writeComparisonPreferences: (
    accountId: string,
    request: WriteComparisonPreferencesRequest,
  ) => Promise<ComparisonWritten>;
  /** The case's family plan, evaluated from what the viewer sees (ADR-0040); null outside a case. */
  readonly plan: (accountId: string) => Promise<FamilyPlanView | null>;
  /** Replaces the case's family plan; `case_invalid` when it names what the case does not hold. */
  readonly writePlan: (accountId: string, request: WriteFamilyPlanRequest) => Promise<PlanWritten>;
  /** The viewer's own family brief (ADR-0043); null outside a case. */
  readonly brief: (accountId: string) => Promise<FamilyBrief | null>;
  /** Replaces the viewer's family brief; null outside a case. */
  readonly writeBrief: (accountId: string, text: string) => Promise<FamilyBrief | null>;
  /** Deletes the viewer's family brief, if any; null outside a case. */
  readonly deleteBrief: (accountId: string) => Promise<FamilyBrief | null>;
  /** Deletes the account's member row, and with it every person it keeps. */
  readonly leave: (accountId: string) => Promise<'left' | 'not_found'>;
}

export interface CaseFilesSettings {
  /** The app_api pool, read when a request first needs it. */
  readonly db: () => Database;
  readonly audit: AuditLog;
  /** Today, which the structure checks read the case as of. */
  readonly today: () => Date;
  /** The pinned countries the guided questions offer and accept. */
  readonly countries: PinnedCountries;
  /** The occupation codes work periods, job offers and registrations may name (ADR-0036). */
  readonly occupations: readonly string[];
  /** The field-of-study codes qualifications may name (ADR-0036). */
  readonly studyFields: readonly string[];
  readonly evaluation: {
    /** The rules in the database (ADR-0031): the engine's catalog and every route it has. */
    readonly rules: () => Promise<{
      readonly catalog: RouteCatalog;
      readonly routeIds: readonly string[];
    }>;
    /** The destination comparison's versions (ADR-0026). */
    readonly comparisons: ComparisonCatalog;
    /** The stars the comparison suggests per country (ADR-0035); none when absent. */
    readonly suggestions?: RatingSuggestions;
    /** The regions of each country and their suggested stars (ADR-0042); none when absent. */
    readonly regions?: RegionSuggestions;
    /** Route version titles in the screen's language (ADR-0037); none leaves them in English. */
    readonly texts?: RuleTexts;
    /** Where to get each document kind, per issuing country (ADR-0039); none when absent. */
    readonly guides?: readonly DocumentGuideEntry[];
    readonly states: () => Promise<DecisionStates>;
    /** Today in São Paulo, which evaluations select versions and compute facts as of. */
    readonly today: () => CalendarDate;
    readonly engineCommit: string;
  };
}

/** The snapshot's limits that every member can count (spec 0007, R1); the rest are the definer's. */
export const caseSizeLimits = {
  people: maxCasePeople,
  members: maxCaseMembers,
  relationships: maxCaseRelationships,
} as const;

/** Raised by the case's definer functions when a limit is reached (SQLSTATE CL001). */
const limitReached = 'CL001';

class Refused extends Error {
  readonly reason: CaseRefusal;
  constructor(reason: CaseRefusal) {
    super(reason);
    this.reason = reason;
  }
}

/** An event of the actor's own account, unless it names another account it happened to. */
type Event = Omit<AuditRecord, 'subjectAccountId' | 'actorAccountId'> & {
  readonly subjectAccountId?: string;
};
const event = <Code extends AuditEventCode>(
  code: Code,
  details: AuditRecord<Code>['details'],
): Event => ({ code, details });

/** The SQLSTATE of a database error, through the query builder's wrapping. */
function sqlState(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ('code' in cause && typeof cause.code === 'string' && /^[0-9A-Z]{5}$/.test(cause.code)) {
      return cause.code;
    }
  }
  return undefined;
}

const refuseUnless = (condition: boolean, reason: CaseRefusal) => {
  if (!condition) throw new Refused(reason);
};

/** Whether a query gave a row: row-level security hides what the viewer may not see or write. */
const one = async (tx: Transaction, query: SQL) =>
  (await tx.execute<Record<string, unknown>>(query)).rows.length > 0;

/** The value an asset's columns hold. */
const assetColumns = (asset: StoredAsset) => ({
  kind: asset.kind,
  amount: asset.value.amount,
  currency: asset.value.currency,
  valuedAt: asset.valuedAt,
  liquid: asset.liquid ?? null,
  sold: asset.sold ?? null,
  country: asset.country ?? null,
  operatingSince: asset.operatingSince ?? null,
  employees: asset.employees ?? null,
});

/** Whether a confirmed invite links the two accounts, either way; the identity sees only its own. */
const linked = (tx: Transaction, accountId: string, other: string) =>
  one(
    tx,
    sql`SELECT FROM account.link
         WHERE (inviter_id = ${accountId} AND invitee_id = ${other})
            OR (invitee_id = ${accountId} AND inviter_id = ${other})`,
  );

const isoDate = (date: Date) => parseCalendarDate(date.toISOString().slice(0, 10));

/**
 * Whether every business a work period newly names is a business the person owns a confirmed
 * share of. A link already stored stays even once the business is sold or reclassified, so that
 * another answer still saves; the snapshot leaves such a link out (ADR-0036).
 */
function linksOwnedBusinesses(rows: CaseRows, personId: string, facts: StoredProfile['facts']) {
  const stored = new Set(
    rows.profiles
      .find((profile) => profile.personId === personId)
      ?.facts.workPeriods?.map(({ business }) => business),
  );
  return (facts.workPeriods ?? []).every(
    ({ business }) =>
      business === undefined || stored.has(business) || ownsBusiness(rows, personId, business),
  );
}

/**
 * Replaces a person's facts and dependence; dependence names other people of the case, every
 * occupation or field of study a code of its classification, and a work period's business one the
 * person owns.
 */
async function saveProfile(
  tx: Transaction,
  rows: CaseRows,
  personId: string,
  facts: StoredProfile['facts'],
  dependsOn: readonly string[] | null,
  codes: KnownCodes,
) {
  refuseUnless(classifiedCodesKnown(facts, codes), 'case_invalid');
  refuseUnless(linksOwnedBusinesses(rows, personId, facts), 'case_invalid');
  const known = new Set(rows.people.map(({ id }) => id));
  refuseUnless(
    dependsOn === null ||
      (new Set(dependsOn).size === dependsOn.length &&
        dependsOn.every((id) => id !== personId && known.has(id))),
    'case_invalid',
  );
  await tx.execute(sql`
    INSERT INTO cases.person_profile (person_id, facts, dependence_answered)
    VALUES (${personId}, ${JSON.stringify(facts)}::jsonb, ${dependsOn !== null})
    ON CONFLICT (person_id) DO UPDATE
      SET facts = excluded.facts, dependence_answered = excluded.dependence_answered,
          updated_at = now()`);
  await tx.execute(sql`DELETE FROM cases.dependence WHERE person_id = ${personId}`);
  if (dependsOn !== null && dependsOn.length > 0) {
    await tx.execute(sql`
      INSERT INTO cases.dependence (case_id, person_id, depends_on_id)
      VALUES ${sql.join(
        dependsOn.map((id) => sql`(${rows.caseId}, ${personId}, ${id})`),
        sql`, `,
      )}`);
  }
}

async function saveFinances(
  tx: Transaction,
  personId: string,
  { incomes, assetsRecordedInFull }: StoredFinances,
) {
  const stored = incomes === undefined ? null : JSON.stringify(incomes);
  await tx.execute(sql`
    INSERT INTO cases.person_finances (person_id, incomes, assets_recorded_in_full)
    VALUES (${personId}, ${stored}::jsonb, ${assetsRecordedInFull})
    ON CONFLICT (person_id) DO UPDATE
      SET incomes = excluded.incomes,
          assets_recorded_in_full = excluded.assets_recorded_in_full, updated_at = now()`);
}

async function insertAsset(tx: Transaction, personId: string, share: string, asset: StoredAsset) {
  const fields = assetColumns(asset);
  const added = await tx.execute<{ id: string | null }>(sql`
    SELECT cases.add_asset(${personId}, ${share}::numeric, ${fields.kind},
                           ${fields.amount}::bigint, ${fields.currency},
                           ${fields.valuedAt}::date, ${fields.liquid}::boolean,
                           ${fields.sold}::text) AS id`);
  const id = added.rows[0]?.id ?? null;
  if (id === null) throw new Refused('not_found');
  // `add_asset` takes the fields every asset has; a business's own fields follow as an update.
  if (asset.kind === 'business') await updateAssetRow(tx, id, asset);
  return id;
}

async function updateAssetRow(tx: Transaction, assetId: string, asset: StoredAsset) {
  const fields = assetColumns(asset);
  refuseUnless(
    await one(
      tx,
      sql`
        UPDATE cases.asset
           SET kind = ${fields.kind}, value_amount = ${fields.amount},
               value_currency = ${fields.currency}, valued_at = ${fields.valuedAt}::date,
               liquid = ${fields.liquid}, sold = ${fields.sold}, country = ${fields.country},
               operating_since = ${fields.operatingSince}, employees = ${fields.employees},
               updated_at = now()
         WHERE id = ${assetId} RETURNING id`,
    ),
    'not_found',
  );
}

async function setOwnerShare(tx: Transaction, assetId: string, personId: string, share: string) {
  const set = await tx.execute<{ set: boolean }>(
    sql`SELECT cases.set_owner(${assetId}, ${personId}, ${share}::numeric) AS set`,
  );
  refuseUnless(set.rows[0]?.set === true, 'not_found');
}

async function deleteOwnerRow(tx: Transaction, assetId: string, personId: string) {
  refuseUnless(
    await one(
      tx,
      sql`
        DELETE FROM cases.asset_owner
         WHERE asset_id = ${assetId} AND person_id = ${personId} RETURNING asset_id`,
    ),
    'not_found',
  );
}

async function saveHeldAssets(
  tx: Transaction,
  personId: string,
  before: readonly HeldAsset[],
  after: readonly HeldAsset[],
) {
  const { dropped, added, updated, reshared } = heldAssetChanges(before, after);
  for (const id of dropped) await deleteOwnerRow(tx, id, personId);
  const addedIds: string[] = [];
  for (const { share, asset } of added) {
    addedIds.push(await insertAsset(tx, personId, share, asset));
  }
  for (const { id, asset } of updated) await updateAssetRow(tx, id, asset);
  for (const { id, share } of reshared) await setOwnerShare(tx, id, personId, share);
  return addedIds;
}

/**
 * Before a person changes keeper: a mark's link names the keeper's own vault document, which the
 * next keeper can neither open nor see. Each mark stays.
 */
async function unlinkMarks(tx: Transaction, personId: string) {
  await tx.execute(sql`
    UPDATE cases.checklist_mark
       SET vault_document_id = NULL, vault_owner_id = NULL, updated_at = now()
     WHERE person_id = ${personId} AND vault_owner_id IS NOT NULL`);
}

interface Answered {
  readonly questionId: QuestionId;
  readonly answer: unknown;
}

/** A question of the flow by its ID; the contract admits only these. */
function asked(questionId: QuestionId): Question {
  const question = questionFlow.find(({ id }) => id === questionId);
  if (question === undefined) throw new Refused('case_invalid');
  return question;
}

/**
 * A proposal's size, below the table's 32 KiB check: the database measures its JSON text form,
 * which adds a space after every colon and comma.
 */
const maxProposalBytes = 24576;

export function createCaseFiles({
  db,
  audit,
  today,
  countries,
  occupations,
  studyFields,
  evaluation,
}: CaseFilesSettings): CaseFiles {
  const known = knownCodes(countries, occupations, studyFields);
  /** The viewer's case as its answers count, initial answers merged (ADR-0045). */
  const readEffective = (tx: Transaction, accountId: string, caseId?: string) =>
    readEffectiveCase(tx, accountId, known, caseId);
  /**
   * Runs one write in the viewer's case under its lock, then records its events once it
   * committed. `work` throws `Refused` to roll back with a refusal.
   */
  const write = async (
    accountId: string,
    work: (tx: Transaction, rows: CaseRows) => Promise<readonly Event[]>,
  ): Promise<CaseWritten> => {
    let events: readonly Event[] = [];
    try {
      const written = await withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) throw new Refused('not_found');
        await lockCase(tx, caseId);
        const before = await readCase(tx, accountId, caseId);
        if (before === undefined) throw new Refused('not_found');
        events = await work(tx, before);
        // The view shows the rows as stored; only the readers that evaluate count initial answers.
        const after = await readCase(tx, accountId, caseId);
        if (after === undefined) throw new Refused('not_found');
        return caseView(after, accountId);
      });
      await recordAll(accountId, events);
      return { ok: true, view: written };
    } catch (error) {
      if (error instanceof Refused) return { ok: false, reason: error.reason };
      if (sqlState(error) === limitReached) return { ok: false, reason: 'case_limit' };
      throw error;
    }
  };

  const recordAll = async (accountId: string, events: readonly Event[]) => {
    for (const entry of events) {
      await audit.record({
        ...entry,
        subjectAccountId: entry.subjectAccountId ?? accountId,
        actorAccountId: accountId,
      });
    }
  };

  /** Evaluates the viewer's case under its identity, the decision states read first; null outside a case. */
  const withEvaluations = async <T>(
    accountId: string,
    work: (
      tx: Transaction,
      rows: CaseRows,
      evaluated: CaseEvaluationsView,
      asOf: EvaluatedAsOf,
    ) => Promise<T>,
  ): Promise<T | null> => {
    const [states, { catalog, routeIds }] = await Promise.all([
      evaluation.states(),
      evaluation.rules(),
    ]);
    const today = evaluation.today();
    return withIdentity(db(), { accountId }, async (tx) => {
      const rows = await readEffective(tx, accountId);
      if (rows === undefined) return null;
      const evaluated = caseEvaluations(rows, {
        catalog,
        routeIds,
        states,
        today,
        engineCommit: evaluation.engineCommit,
        ...(evaluation.texts === undefined ? {} : { texts: evaluation.texts }),
      });
      return work(tx, rows, evaluated, { states, today, routeIds });
    });
  };

  /** The viewer's stored preferences, or none chosen yet; row-level security shows only theirs. */
  const storedPreferences = async (tx: Transaction, accountId: string) => {
    const stored = await tx.execute<{ preferences: unknown }>(
      sql`SELECT preferences FROM cases.comparison_preferences WHERE account_id = ${accountId}`,
    );
    const row = stored.rows[0];
    return row === undefined ? noPreferences : comparisonPreferencesSchema.parse(row.preferences);
  };

  const comparisonOf = (
    rows: CaseRows,
    accountId: string,
    evaluated: CaseEvaluationsView,
    preferences: ComparisonPreferences,
    asOf: EvaluatedAsOf,
  ) =>
    destinationComparison(rows, accountId, evaluated, preferences, {
      catalog: evaluation.comparisons,
      ...(evaluation.suggestions === undefined ? {} : { suggestions: evaluation.suggestions }),
      ...(evaluation.regions === undefined ? {} : { regions: evaluation.regions }),
      ...asOf,
    });

  const planSettings = (catalog: RouteCatalog, states: DecisionStates) => ({
    catalog,
    states,
    today: evaluation.today(),
    engineCommit: evaluation.engineCommit,
    ...(evaluation.texts === undefined ? {} : { texts: evaluation.texts }),
  });

  const keptPerson = (rows: CaseRows, personId: string) => {
    const person = rows.people.find((row) => row.id === personId && row.keptByMe);
    if (person === undefined) throw new Refused('not_found');
    return person;
  };

  /** An open proposal another member made for a person the viewer keeps, which the viewer decides. */
  const decided = (rows: CaseRows, proposalId: string) => {
    const proposal = rows.proposals.find(({ id }) => id === proposalId);
    if (proposal === undefined) throw new Refused('not_found');
    keptPerson(rows, proposal.personId);
    return proposal;
  };

  const members = (rows: CaseRows) => rows.people.filter((row) => row.caseMember).length;

  const view = (accountId: string) =>
    withIdentity(db(), { accountId }, async (tx) => {
      const rows = await readCase(tx, accountId);
      return rows === undefined ? null : caseView(rows, accountId);
    });

  /**
   * Saves what the answered questions changed of a kept person, then closes the open proposals the
   * save decides (ADR-0045): on a question the keeper had not answered, every one; on one they had,
   * those their new answer matches or replaces. Each closes as accepted when the keeper kept its
   * answer, else superseded. `added` holds the IDs of the assets the save added, in order.
   */
  const saveState = async (
    tx: Transaction,
    rows: CaseRows,
    personId: string,
    after: QuestionState,
    questionIds: readonly QuestionId[],
  ): Promise<{ readonly events: readonly Event[]; readonly added: readonly string[] }> => {
    const before = questionState(rows, personId);
    let added: readonly string[] = [];
    const answered = new Set(questionIds.map((questionId) => asked(questionId).target.kind));
    if (answered.has('fact') || answered.has('marker') || answered.has('dependence')) {
      await saveProfile(tx, rows, personId, after.facts, after.dependsOn, known);
    }
    if ((answered.has('incomes') || answered.has('assetsMarker')) && after.finances) {
      await saveFinances(tx, personId, after.finances);
    }
    if (answered.has('assets')) {
      added = await saveHeldAssets(tx, personId, before.assets, after.assets);
    }
    if (answered.has('relationships')) {
      const details = new Map(after.relationships.map((row) => [row.id, row.relationship]));
      const relationships = rows.relationships.map(({ id, ...relationship }) => ({
        id,
        ...(details.get(id) ?? relationship),
      }));
      refuseUnless(
        validCaseStructure(rows.people, relationships, isoDate(today())),
        'case_invalid',
      );
      const stored = new Map(before.relationships.map((row) => [row.id, row.relationship]));
      for (const { id, relationship } of after.relationships) {
        const details = JSON.stringify(relationship.details);
        if (details === JSON.stringify(stored.get(id)?.details)) continue;
        refuseUnless(
          await one(
            tx,
            sql`UPDATE cases.relationship SET details = ${details}::jsonb
                 WHERE id = ${id} RETURNING id`,
          ),
          'not_found',
        );
      }
    }
    const saved = [...questionIds];
    await tx.execute(sql`
      INSERT INTO cases.person_profile (person_id, facts, answered_questions)
      VALUES (${personId}, '{}'::jsonb, ${textArray(saved)})
      ON CONFLICT (person_id) DO UPDATE
        SET answered_questions = ARRAY(
          SELECT DISTINCT unnest(cases.person_profile.answered_questions || excluded.answered_questions)
           ORDER BY 1)`);
    // Saving a step resends its answers unchanged, which decides no suggestion: the keeper accepts or declines it.
    const events: Event[] = [];
    const answeredBefore = answeredBy(rows, personId);
    for (const questionId of questionIds) {
      const question = asked(questionId);
      const initial = !keeperAnswered(question, before, answeredBefore);
      const changed =
        JSON.stringify(answerOf(question, before)) !== JSON.stringify(answerOf(question, after));
      for (const proposal of rows.proposals) {
        if (proposal.personId !== personId || proposal.questionId !== questionId) continue;
        const kept = proposalKept(question, after, proposal, known);
        if (!initial && !changed && !kept) continue;
        refuseUnless(
          await one(
            tx,
            sql`UPDATE cases.answer_proposal
                   SET status = ${kept ? 'accepted' : 'superseded'}, decided_at = now()
                 WHERE id = ${proposal.id} AND status = 'open' RETURNING id`,
          ),
          'not_found',
        );
        if (!kept) continue;
        const accepted = event('answer_proposal_accepted', {
          personId,
          questionId,
          authorAccountId: proposal.author,
        });
        events.push(accepted, { ...accepted, subjectAccountId: proposal.author });
      }
    }
    return { events, added };
  };

  const saveAnswers = async (
    tx: Transaction,
    rows: CaseRows,
    personId: string,
    answers: readonly Answered[],
  ): Promise<readonly Event[]> => {
    const applied = applyAnswers(questionState(rows, personId), answers, known);
    if (!applied.ok) throw new Refused('case_invalid');
    const saved = answers.map(({ questionId }) => questionId);
    return (await saveState(tx, rows, personId, applied.state, saved)).events;
  };

  const personOf = (rows: CaseRows, accountId: string) =>
    rows.people.find((row) => row.accountId === accountId);

  const ownPerson = (rows: CaseRows, accountId: string) => {
    const person = personOf(rows, accountId);
    if (person === undefined) throw new Refused('not_found');
    return person;
  };

  /**
   * What a Feudo summary is matched against: the person's finances as stored, so a save never takes
   * another member's answer for them as their own (ADR-0045).
   */
  const financesToMatch = async (tx: Transaction, rows: CaseRows, personId: string) => {
    const { assets, finances } = questionState(rows, personId);
    return {
      assets,
      ...(finances?.incomes === undefined ? {} : { incomes: finances.incomes }),
      links: await readFeudoLinks(tx, personId),
    };
  };

  /**
   * Stores the viewer's answers for a person they do not keep as their answer proposals, one per
   * question, each replacing the viewer's earlier one (ADR-0045). "Não sei", a completeness "no",
   * or an answer that reads the same as what the viewer already sees of the person is no proposal:
   * it only withdraws the viewer's earlier one.
   */
  const proposeAnswers = async (
    tx: Transaction,
    rows: CaseRows,
    accountId: string,
    person: CasePersonRow,
    answers: readonly Answered[],
  ): Promise<readonly Event[]> => {
    const fits = { personId: person.id, people: new Set(rows.people.map(({ id }) => id)) };
    refuseUnless(
      answers.every(
        ({ questionId, answer }) =>
          proposable(asked(questionId)) &&
          (readsAsNoAnswer(asked(questionId), answer) ||
            proposalFits(asked(questionId), answer, fits)) &&
          Buffer.byteLength(JSON.stringify({ questionId, answer })) <= maxProposalBytes,
      ),
      'case_invalid',
    );
    refuseUnless(applyAnswers(emptyQuestionState, answers, known).ok, 'case_invalid');
    const seen = questionState(rows, person.id);
    const events: Event[] = [];
    for (const { questionId, answer } of answers) {
      const question = asked(questionId);
      const own = rows.proposals.find(
        (proposal) =>
          proposal.personId === person.id &&
          proposal.questionId === questionId &&
          proposal.author === accountId,
      );
      const noAnswer = readsAsNoAnswer(question, answer);
      if (own !== undefined && !noAnswer) {
        const proposed = applyAnswers(
          emptyQuestionState,
          [{ questionId, answer: own.answer }],
          known,
        );
        if (proposed.ok && answerReadsAs(question, proposed.state, questionId, answer, known)) {
          continue;
        }
      }
      if (own !== undefined) {
        await tx.execute(sql`DELETE FROM cases.answer_proposal WHERE id = ${own.id}`);
      }
      if (noAnswer || answerReadsAs(question, seen, questionId, answer, known)) continue;
      await tx.execute(sql`
        INSERT INTO cases.answer_proposal
          (case_id, person_id, question_id, author_account_id, answer)
        VALUES (${rows.caseId}, ${person.id}, ${questionId}, ${accountId},
                ${JSON.stringify({ questionId, answer })}::jsonb)`);
      const proposed = event('answer_proposed', {
        personId: person.id,
        questionId,
        authorAccountId: accountId,
      });
      events.push(proposed, { ...proposed, subjectAccountId: person.keeperAccountId });
    }
    return events;
  };

  return {
    view,

    async create(accountId, displayName) {
      const caseId = await withIdentity(db(), { accountId }, async (tx) => {
        const created = await tx.execute<{ id: string | null }>(
          sql`SELECT cases.create_case(${displayName}) AS id`,
        );
        return created.rows[0]?.id ?? null;
      });
      if (caseId === null) return { ok: false, reason: 'case_exists' };
      await recordAll(accountId, [event('case_created', { caseId })]);
      const created = await view(accountId);
      if (created === null) throw new Error('A case just created is not visible to its member');
      return { ok: true, view: created };
    },

    addPerson: (accountId, { displayName, caseMember }) =>
      write(accountId, async (tx, rows) => {
        refuseUnless(rows.people.length < caseSizeLimits.people, 'case_limit');
        refuseUnless(!caseMember || members(rows) < caseSizeLimits.members, 'case_limit');
        const added = await tx.execute<{ id: string }>(sql`
          INSERT INTO cases.person (case_id, keeper_account_id, display_name, case_member)
          VALUES (${rows.caseId}, ${accountId}, ${displayName}, ${caseMember}) RETURNING id`);
        const personId = added.rows[0]?.id;
        if (personId === undefined) throw new Error('An added person has no ID');
        return [event('person_added', { personId })];
      }),

    updatePerson: (accountId, { personId, displayName, caseMember }) =>
      write(accountId, async (tx, rows) => {
        const person = keptPerson(rows, personId);
        refuseUnless(caseMember || person.accountId === null, 'case_invalid');
        refuseUnless(
          !caseMember || person.caseMember || members(rows) < caseSizeLimits.members,
          'case_limit',
        );
        await tx.execute(sql`
          UPDATE cases.person SET display_name = ${displayName}, case_member = ${caseMember}
           WHERE id = ${personId}`);
        return [];
      }),

    removePerson: (accountId, personId) =>
      write(accountId, async (tx) => {
        refuseUnless(
          await one(tx, sql`DELETE FROM cases.person WHERE id = ${personId} RETURNING id`),
          'not_found',
        );
        return [event('person_removed', { personId })];
      }),

    handOver: (accountId, { personId, accountId: newKeeper }) =>
      write(accountId, async (tx) => {
        await unlinkMarks(tx, personId);
        // The next keeper's own proposals on the person would otherwise come back after another hand-over.
        await tx.execute(sql`
          UPDATE cases.answer_proposal SET status = 'superseded', decided_at = now()
           WHERE person_id = ${personId} AND author_account_id = ${newKeeper} AND status = 'open'`);
        const handed = await tx.execute<{ handed: boolean }>(
          sql`SELECT cases.hand_over(${personId}, ${newKeeper}) AS handed`,
        );
        refuseUnless(handed.rows[0]?.handed === true, 'not_found');
        return [event('person_handed_over', { personId, accountId: newKeeper })];
      }),

    addMember: (accountId, request) =>
      write(accountId, async (tx, rows) => {
        if (rows.people.some((row) => row.accountId === request.accountId)) return [];
        // cases_definer stays in its schema (guard 6), so the link is read here, under row-level security.
        refuseUnless(await linked(tx, accountId, request.accountId), 'not_found');
        const personId = 'personId' in request ? request.personId : null;
        const displayName = 'displayName' in request ? request.displayName : null;
        const takenOver = rows.people.find((row) => row.id === personId);
        refuseUnless(
          personId === null || (takenOver?.keptByMe === true && takenOver.accountId === null),
          'not_found',
        );
        refuseUnless(personId !== null || rows.people.length < caseSizeLimits.people, 'case_limit');
        refuseUnless(
          takenOver?.caseMember === true || members(rows) < caseSizeLimits.members,
          'case_limit',
        );
        if (personId !== null) await unlinkMarks(tx, personId);
        const joined = await tx.execute<{ outcome: string }>(sql`
          SELECT cases.join_case(${request.accountId}, ${personId}::uuid, ${displayName}::text)
                 AS outcome`);
        const outcome = joined.rows[0]?.outcome;
        if (outcome === 'unchanged') return [];
        refuseUnless(outcome !== 'case_exists', 'case_exists');
        refuseUnless(outcome === 'joined', 'not_found');
        const added = event('member_joined', {
          caseId: rows.caseId,
          accountId: request.accountId,
        });
        return [added, { ...added, subjectAccountId: request.accountId }];
      }),

    writeProfile: (accountId, { personId, facts, dependsOn }) =>
      write(accountId, async (tx, rows) => {
        keptPerson(rows, personId);
        await saveProfile(tx, rows, personId, facts, dependsOn, known);
        return [];
      }),

    writeFinances: (accountId, { personId, ...finances }) =>
      write(accountId, async (tx, rows) => {
        keptPerson(rows, personId);
        await saveFinances(tx, personId, finances);
        return [];
      }),

    replaceShares: (accountId, { personId, ...wanted }) =>
      write(accountId, async (tx, rows) => {
        keptPerson(rows, personId);
        const others = new Set(
          rows.people
            .filter((row) => row.accountId !== null && row.accountId !== accountId)
            .map((row) => row.accountId),
        );
        const changes: Event[] = [];
        for (const scope of shareScopes) {
          const target = new Set(wanted[scope]);
          refuseUnless(
            [...target].every((id) => others.has(id)),
            'case_invalid',
          );
          const current = new Set(
            rows.shares
              .filter((row) => row.personId === personId && row.scope === scope)
              .map((row) => row.accountId),
          );
          for (const grantee of current) {
            if (target.has(grantee)) continue;
            await tx.execute(sql`
              DELETE FROM cases.share WHERE person_id = ${personId}
                 AND grantee_account_id = ${grantee} AND scope = ${scope}`);
            changes.push(shareEvent('share_revoked', personId, grantee, scope));
          }
          for (const grantee of target) {
            if (current.has(grantee)) continue;
            await tx.execute(sql`
              INSERT INTO cases.share (case_id, person_id, grantee_account_id, scope)
              VALUES (${rows.caseId}, ${personId}, ${grantee}, ${scope})`);
            changes.push(shareEvent('share_granted', personId, grantee, scope));
          }
        }
        return changes;
      }),

    addRelationship: (accountId, relationship) =>
      write(accountId, async (tx, rows) => {
        const ends = rows.people.filter(
          (row) => row.id === relationship.from || row.id === relationship.to,
        );
        refuseUnless(ends.length === 2 && ends.some((row) => row.keptByMe), 'not_found');
        refuseUnless(rows.relationships.length < caseSizeLimits.relationships, 'case_limit');
        refuseUnless(
          validCaseStructure(rows.people, [...rows.relationships, relationship], isoDate(today())),
          'case_invalid',
        );
        await tx.execute(sql`
          INSERT INTO cases.relationship (case_id, kind, from_person_id, to_person_id, details)
          VALUES (${rows.caseId}, ${relationship.kind}, ${relationship.from}, ${relationship.to},
                  ${JSON.stringify(relationship.details)}::jsonb)`);
        return [];
      }),

    removeRelationship: (accountId, relationshipId) =>
      write(accountId, async (tx) => {
        refuseUnless(
          await one(
            tx,
            sql`DELETE FROM cases.relationship WHERE id = ${relationshipId} RETURNING id`,
          ),
          'not_found',
        );
        return [];
      }),

    addAsset: (accountId, { personId, share, asset }) =>
      write(accountId, async (tx) => {
        await insertAsset(tx, personId, share, asset);
        return [];
      }),

    updateAsset: (accountId, { assetId, asset }) =>
      write(accountId, async (tx) => {
        await updateAssetRow(tx, assetId, asset);
        return [];
      }),

    removeAsset: (accountId, assetId) =>
      write(accountId, async (tx) => {
        refuseUnless(
          await one(tx, sql`DELETE FROM cases.asset WHERE id = ${assetId} RETURNING id`),
          'not_found',
        );
        return [];
      }),

    setOwner: (accountId, { assetId, personId, share }) =>
      write(accountId, async (tx) => {
        await setOwnerShare(tx, assetId, personId, share);
        return [];
      }),

    confirmOwner: (accountId, { assetId, personId }) =>
      write(accountId, async (tx) => {
        refuseUnless(
          await one(
            tx,
            sql`
              UPDATE cases.asset_owner SET confirmed = true
               WHERE asset_id = ${assetId} AND person_id = ${personId} RETURNING asset_id`,
          ),
          'not_found',
        );
        return [];
      }),

    removeOwner: (accountId, { assetId, personId }) =>
      write(accountId, async (tx) => {
        await deleteOwnerRow(tx, assetId, personId);
        return [];
      }),

    questions: (accountId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffective(tx, accountId);
        if (rows === undefined) return null;
        const own = await readOwnProposals(tx, rows, accountId);
        return caseQuestions(rows, countries, { occupations, studyFields }, own, known);
      }),

    playback: (accountId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffective(tx, accountId);
        return rows === undefined ? null : casePlayback(rows, accountId, isoDate(today()));
      }),

    evaluations: (accountId) =>
      withEvaluations(accountId, (_tx, _rows, evaluated) => Promise.resolve(evaluated)),

    recognitionHolders: (accountId, tracks) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffective(tx, accountId);
        return rows === undefined ? null : caseRecognitionHolders(rows, tracks, evaluation.today());
      }),

    routeDocuments: async (accountId, routeId, principalId) => {
      const [states, { catalog }] = await Promise.all([evaluation.states(), evaluation.rules()]);
      return withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffective(tx, accountId);
        if (rows === undefined) return null;
        const marks = await tx.execute<{
          person_id: string;
          document_id: string;
          state: MarkState;
          vault_document_id: string | null;
          vault_owner_id: string | null;
        }>(sql`
          SELECT person_id, document_id, state, vault_document_id, vault_owner_id
            FROM cases.checklist_mark
           WHERE case_id = ${rows.caseId} AND route_id = ${routeId}
           ORDER BY person_id, document_id`);
        const seen: SeenMark[] = marks.rows.map((row) => ({
          personId: row.person_id,
          documentId: row.document_id,
          mark: {
            state: row.state,
            linked: row.vault_document_id !== null,
            // Which document it is stays with its owner, who alone may open it.
            vaultDocumentId: row.vault_owner_id === accountId ? row.vault_document_id : null,
          },
        }));
        return caseRouteDocuments(
          rows,
          routeId,
          principalId,
          {
            catalog,
            states,
            today: evaluation.today(),
            engineCommit: evaluation.engineCommit,
            guides: evaluation.guides ?? [],
            ...(evaluation.texts === undefined ? {} : { texts: evaluation.texts }),
          },
          seen,
        );
      });
    },

    setMark: async (accountId, { routeId, personId, documentId, mark }) => {
      let country: string | undefined;
      if (mark !== null) {
        const [states, { catalog }] = await Promise.all([evaluation.states(), evaluation.rules()]);
        const asOf = evaluation.today();
        const selected = selectRouteVersion(catalog, routeId, {
          rulesAsOf: asOf,
          today: asOf,
          states,
        });
        if (selected.kind !== 'active') return 'not_found';
        country = selected.entry.version.country;
      }
      return withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return 'not_found';
        // One write per case at a time, so the count below holds.
        await lockCase(tx, caseId);
        const kept = await one(
          tx,
          sql`SELECT FROM cases.person
               WHERE id = ${personId} AND case_id = ${caseId}
                 AND keeper_account_id = ${accountId}`,
        );
        if (!kept) return 'not_found';
        if (mark === null) {
          await tx.execute(sql`
            DELETE FROM cases.checklist_mark
             WHERE person_id = ${personId} AND route_id = ${routeId}
               AND document_id = ${documentId}`);
          return 'set';
        }
        const { state, vaultDocumentId } = mark;
        if (
          vaultDocumentId !== null &&
          !(await lockOwnDocuments(tx, accountId, [vaultDocumentId]))
        ) {
          return 'not_found';
        }
        const others = await tx.execute<{ count: number }>(sql`
          SELECT count(*)::int AS count FROM cases.checklist_mark
           WHERE person_id = ${personId} AND route_id = ${routeId}
             AND document_id <> ${documentId}`);
        if ((others.rows[0]?.count ?? 0) >= maxChecklistMarks) return 'case_limit';
        const owner = vaultDocumentId === null ? null : accountId;
        await tx.execute(sql`
          INSERT INTO cases.checklist_mark
            (case_id, person_id, route_id, document_id, state, vault_document_id, vault_owner_id)
          VALUES (${caseId}, ${personId}, ${routeId}, ${documentId}, ${state},
                  ${vaultDocumentId}, ${owner})
          ON CONFLICT (person_id, route_id, document_id) DO UPDATE
            SET state = excluded.state, vault_document_id = excluded.vault_document_id,
                vault_owner_id = excluded.vault_owner_id, updated_at = now()`);
        if (vaultDocumentId !== null && country !== undefined) {
          await fileUnderCountry(tx, accountId, [vaultDocumentId], country);
        }
        return 'set';
      });
    },

    reportRule: async (accountId, { routeId, versionNumber, requirementId, reason, note }) => {
      const reported = await withEvaluations(accountId, async (tx, rows, evaluated) => {
        // Taken from the reporter's own results, so a report names only a requirement they saw.
        const shown = evaluated.results.some(
          (result) =>
            result.routeId === routeId &&
            result.version?.number === versionNumber &&
            result.requirements.some(({ id }) => id === requirementId),
        );
        if (!shown) return undefined;
        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO cases.rule_report
            (case_id, reporter_account_id, route_id, version_number, requirement_id, reason, note)
          VALUES (${rows.caseId}, ${accountId}, ${routeId}, ${versionNumber}, ${requirementId},
                  ${reason}, ${note ?? null})
          RETURNING id`);
        return inserted.rows[0]?.id;
      });
      if (reported === undefined || reported === null) return 'not_found';
      await recordAll(accountId, [
        event('rule_reported', { reportId: reported, routeId, number: versionNumber }),
      ]);
      return 'reported';
    },

    previewFeudo: (accountId, figures) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readCase(tx, accountId);
        const person = rows === undefined ? undefined : personOf(rows, accountId);
        if (rows === undefined || person === undefined) return null;
        const matched = await financesToMatch(tx, rows, person.id);
        const counted = await readEffective(tx, accountId, rows.caseId);
        const incomes = counted && questionState(counted, person.id).finances?.incomes;
        return {
          preview: previewFeudoImport(figures, matched),
          revision: importRevision(matched),
          incomesAnsweredByOther: JSON.stringify(incomes) !== JSON.stringify(matched.incomes),
        };
      }),

    importFeudo: (accountId, confirmation) =>
      write(accountId, async (tx, rows) => {
        const { id: personId } = ownPerson(rows, accountId);
        const matched = await financesToMatch(tx, rows, personId);
        if (importRevision(matched) !== confirmation.revision) throw new Refused('case_invalid');
        const planned = planFeudoImport(confirmation, matched, known.countries);
        if (!planned.ok) throw new Refused(planned.reason);
        const { plan } = planned;
        const questionIds: QuestionId[] = [];
        if (plan.incomes !== null) questionIds.push('incomes');
        if (plan.positionLinks.length > 0) questionIds.push('assets');
        if (questionIds.length === 0) return [];
        const before = questionState(rows, personId);
        const saved = await saveState(
          tx,
          rows,
          personId,
          {
            ...before,
            assets: plan.assets,
            // An import never says the assets are recorded in full.
            finances:
              plan.incomes === null
                ? before.finances
                : {
                    incomes: plan.incomes,
                    assetsRecordedInFull: before.finances?.assetsRecordedInFull ?? false,
                  },
          },
          questionIds,
        );
        await saveFeudoLinks(tx, rows.caseId, personId, plan, saved.added);
        return [
          ...saved.events,
          event('finances_imported', {
            caseId: rows.caseId,
            positions: plan.positionLinks.length,
            incomes: plan.incomeLinks.length,
          }),
        ];
      }),

    answerQuestions: (accountId, { personId, answers }) =>
      write(accountId, async (tx, rows) => {
        const person = rows.people.find((row) => row.id === personId);
        if (person === undefined) throw new Refused('not_found');
        return person.keptByMe
          ? saveAnswers(tx, rows, personId, answers)
          : proposeAnswers(tx, rows, accountId, person, answers);
      }),

    acceptProposal: (accountId, proposalId) =>
      write(accountId, async (tx, rows) => {
        const proposal = decided(rows, proposalId);
        const fits = {
          personId: proposal.personId,
          people: new Set(rows.people.map(({ id }) => id)),
        };
        refuseUnless(
          proposalFits(asked(proposal.questionId), proposal.answer, fits),
          'case_invalid',
        );
        // The keeper's write path saves it and closes it, as accepted, with the others it decides.
        const events = await saveAnswers(tx, rows, proposal.personId, [
          { questionId: proposal.questionId, answer: proposal.answer },
        ]);
        refuseUnless(
          await one(
            tx,
            sql`SELECT id FROM cases.answer_proposal WHERE id = ${proposalId} AND status = 'accepted'`,
          ),
          'case_invalid',
        );
        return events;
      }),

    declineProposal: (accountId, proposalId) =>
      write(accountId, async (tx, rows) => {
        const proposal = decided(rows, proposalId);
        refuseUnless(
          await one(
            tx,
            sql`UPDATE cases.answer_proposal SET status = 'declined', decided_at = now()
                 WHERE id = ${proposalId} AND status = 'open' RETURNING id`,
          ),
          'not_found',
        );
        const declined = event('answer_proposal_declined', {
          personId: proposal.personId,
          questionId: proposal.questionId,
          authorAccountId: proposal.author,
        });
        return [declined, { ...declined, subjectAccountId: proposal.author }];
      }),

    withdrawProposal: (accountId, proposalId) =>
      write(accountId, async (tx, rows) => {
        refuseUnless(
          rows.proposals.some(({ id, author }) => id === proposalId && author === accountId),
          'not_found',
        );
        refuseUnless(
          await one(
            tx,
            sql`DELETE FROM cases.answer_proposal
                 WHERE id = ${proposalId} AND status = 'open' RETURNING id`,
          ),
          'not_found',
        );
        return [];
      }),

    comparison: (accountId) =>
      withEvaluations(accountId, async (tx, rows, evaluated, asOf) =>
        comparisonOf(rows, accountId, evaluated, await storedPreferences(tx, accountId), asOf),
      ),

    async writeComparisonPreferences(accountId, request) {
      const written = await withEvaluations(
        accountId,
        async (tx, rows, evaluated, asOf): Promise<ComparisonWritten> => {
          const next = nextPreferences(
            await storedPreferences(tx, accountId),
            request,
            newOwnCriterionId,
            comparedCountries(asOf.routeIds),
          );
          if (next === undefined) return { ok: false, reason: 'case_invalid' };
          await tx.execute(sql`
            INSERT INTO cases.comparison_preferences (account_id, case_id, preferences)
            VALUES (${accountId}, ${rows.caseId}, ${JSON.stringify(next)}::jsonb)
            ON CONFLICT (account_id) DO UPDATE
              SET preferences = excluded.preferences, updated_at = now()`);
          return { ok: true, view: comparisonOf(rows, accountId, evaluated, next, asOf) };
        },
      );
      return written ?? { ok: false, reason: 'not_found' };
    },

    brief: (accountId) =>
      withIdentity(db(), { accountId }, async (tx) =>
        (await memberCase(tx, accountId)) === undefined ? null : readBrief(tx, accountId),
      ),

    writeBrief: (accountId, text) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return null;
        // Under the case's lock, so leaving the case cannot remove the member row in between.
        await lockCase(tx, caseId);
        if ((await memberCase(tx, accountId)) === undefined) return null;
        await saveBrief(tx, accountId, caseId, text);
        return readBrief(tx, accountId);
      }),

    deleteBrief: (accountId) =>
      withIdentity(db(), { accountId }, async (tx) => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return null;
        await lockCase(tx, caseId);
        await deleteBrief(tx, accountId);
        return { brief: null };
      }),

    plan: async (accountId) => {
      const [states, { catalog }] = await Promise.all([evaluation.states(), evaluation.rules()]);
      return withIdentity(db(), { accountId }, async (tx) => {
        const rows = await readEffective(tx, accountId);
        return rows === undefined
          ? null
          : familyPlan(rows, await readPlan(tx, rows.caseId), planSettings(catalog, states));
      });
    },

    async writePlan(accountId, { revision, moves }) {
      const [states, { catalog, routeIds }] = await Promise.all([
        evaluation.states(),
        evaluation.rules(),
      ]);
      type Saved =
        Exclude<PlanWritten, { ok: true }> | { ok: true; caseId: string; view: FamilyPlanView };
      const written = await withIdentity(db(), { accountId }, async (tx): Promise<Saved> => {
        const caseId = await memberCase(tx, accountId);
        if (caseId === undefined) return { ok: false, reason: 'not_found' };
        await lockCase(tx, caseId);
        const rows = await readEffective(tx, accountId, caseId);
        if (rows === undefined) return { ok: false, reason: 'not_found' };
        if (planRevision(await readPlan(tx, caseId)) !== revision) {
          return { ok: false, reason: 'plan_changed' };
        }
        if (!planFitsCase(rows, moves, routeIds)) return { ok: false, reason: 'case_invalid' };
        await savePlan(tx, caseId, moves);
        // Read back, so the answer's revision is the one the next write is checked against.
        const stored = await readPlan(tx, caseId);
        return { ok: true, caseId, view: familyPlan(rows, stored, planSettings(catalog, states)) };
      });
      if (written.ok) {
        await recordAll(accountId, [
          event('plan_written', { caseId: written.caseId, moves: moves.length }),
        ]);
      }
      return written.ok ? { ok: true, view: written.view } : written;
    },

    async leave(accountId) {
      const caseId = await withIdentity(db(), { accountId }, async (tx) => {
        const found = await memberCase(tx, accountId);
        if (found === undefined) return undefined;
        await lockCase(tx, found);
        await tx.execute(sql`DELETE FROM cases.member WHERE account_id = ${accountId}`);
        return found;
      });
      if (caseId === undefined) return 'not_found';
      await recordAll(accountId, [event('member_left', { caseId })]);
      return 'left';
    },
  };
}

/** An own criterion's ID: `own-` and 32 random bits, which the domain checks for collisions. */
const newOwnCriterionId = () => `own-${randomBytes(4).toString('hex')}`;

function shareEvent(
  code: 'share_granted' | 'share_revoked',
  personId: string,
  accountId: string,
  scope: ShareScope,
): Event {
  return event(code, { personId, accountId, scope });
}
