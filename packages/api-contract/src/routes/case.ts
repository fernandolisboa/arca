import {
  calendarDateSchema,
  caseIntakeDraftSchema,
  costTotalSchema,
  originalTitleSchema,
  shownRouteSchema,
  shownSourcesSchema,
  shownTitleSchema,
  unitsMoneySchema,
  shownRouteResultSchema,
  plainSourceSchema,
  tagSchema,
  countryCodeSchema,
  durationSchema,
  routeIdSchema,
  slugSchema,
  displayNameSchema,
  feudoConfirmationSchema,
  feudoFiguresSchema,
  feudoPreviewSchema,
  isNewReference,
  maxCaseMembers,
  maxCasePeople,
  markStates,
  occupationCodeSchema,
  proposalStatuses,
  questionFlow,
  questionIds,
  questionSteps,
  studyFieldCodeSchema,
  sentenceSchema,
  shareScopeSchema,
  shareScopes,
  startsInPlan,
  storedAssetSchema,
  storedFinancesSchema,
  storedOwnerShareSchema,
  storedProfileFactsSchema,
  storedRelationshipSchema,
} from '@arca/domain';
import { z } from 'zod';
import type { RouteDefinition } from './index.js';

/*
 * The family's case (spec 0007, R3). Every route needs a session and a confirmed account
 * (401 without a session, 403 account_unconfirmed); writes count against 300 per hour per
 * account (429 rate_limited) and answer the case as the viewer now sees it. A person, asset or
 * relationship the viewer may not write answers 404 not_found, the same as one that does not
 * exist; 409 case_limit says only that a limit is reached, never what a hidden row holds.
 */

export { isNewReference, markStates, maxCaseMembers, maxCasePeople, shareScopes, startsInPlan };
export {
  type FeudoConfirmation,
  type FeudoLineStatus,
  type FeudoPreview,
  type FeudoSummary,
  feudoFigures,
  maxFeudoFileBytes,
  readFeudoSummary,
} from '@arca/domain';

export const CaseProfile = z.strictObject({
  facts: storedProfileFactsSchema,
  /** The people this person depends on financially; null while that is unknown. */
  dependsOn: z.array(z.uuid()).max(20).nullable(),
});
export type CaseProfile = z.infer<typeof CaseProfile>;

const grantees = z.array(z.uuid()).max(maxCaseMembers);
export const CaseShares = z.strictObject({
  profile: grantees,
  finances: grantees,
  /** Read only: who sees the person's document checklist marks (spec #519). */
  checklist: grantees,
});
export type CaseShares = z.infer<typeof CaseShares>;

export const CasePerson = z.object({
  id: z.uuid(),
  displayName: displayNameSchema,
  /** A member of the case, whom results are for, or a relative outside it. */
  caseMember: z.boolean(),
  /** The person's own account; null for a person without one, such as a child. */
  accountId: z.uuid().nullable(),
  /** The viewer keeps this person, so writes their rows and decides who sees them. */
  keptByMe: z.boolean(),
  /** Null when not written yet, or not shared with the viewer. */
  profile: CaseProfile.nullable(),
  finances: storedFinancesSchema.nullable(),
  /** The members who see this person's data, by scope; only for people the viewer keeps. */
  shares: CaseShares.nullable(),
  /** What the keeper of a person the viewer does not keep shares with the viewer. */
  sharedWithMe: z.array(shareScopeSchema).max(shareScopes.length),
  /**
   * For a person the viewer keeps, the other members' open answer proposals for them to review
   * (ADR-0045): initial answers, confirmed by saving their step, and suggestions, accepted or
   * declined; 0 for anyone else.
   */
  proposalsWaiting: z.number().int().min(0),
});
export type CasePerson = z.infer<typeof CasePerson>;

export const CaseRelationship = z.object({
  id: z.uuid(),
  /** The viewer keeps one of its two people, so may remove it. */
  editable: z.boolean(),
  relationship: storedRelationshipSchema,
});
export type CaseRelationship = z.infer<typeof CaseRelationship>;

export const CaseAssetOwner = z.object({
  personId: z.uuid(),
  share: storedOwnerShareSchema,
  /** A pending row waits for the person's keeper; results count confirmed rows only. */
  confirmed: z.boolean(),
});

export const CaseAsset = z.object({
  id: z.uuid(),
  /** The viewer keeps a confirmed owner, so may change or remove it and name co-owners. */
  editable: z.boolean(),
  asset: storedAssetSchema,
  /** The owner rows the viewer sees. */
  owners: z.array(CaseAssetOwner),
});
export type CaseAsset = z.infer<typeof CaseAsset>;

export const CaseView = z.object({
  caseId: z.uuid(),
  /** The viewer's own person. */
  me: z.uuid(),
  people: z.array(CasePerson),
  relationships: z.array(CaseRelationship),
  /** The assets with an owner row the viewer sees. */
  assets: z.array(CaseAsset),
});
export type CaseView = z.infer<typeof CaseView>;

/** The case as the viewer sees it; null before the account is in one. */
export const CaseResponse = z.object({ case: CaseView.nullable() });
export type CaseResponse = z.infer<typeof CaseResponse>;

const person = { personId: z.uuid() };
const owned = { assetId: z.uuid() };

export const CreateCaseRequest = z.strictObject({ displayName: displayNameSchema });
export const AddCasePersonRequest = z.strictObject({
  displayName: displayNameSchema,
  caseMember: z.boolean(),
});
export const UpdateCasePersonRequest = AddCasePersonRequest.extend(person);
export const CasePersonReference = z.strictObject(person);
export const HandOverCasePersonRequest = z.strictObject({ ...person, accountId: z.uuid() });
/** A new member: a new person with their name, or a person the viewer keeps who has no account. */
export const AddCaseMemberRequest = z.union([
  z.strictObject({ accountId: z.uuid(), displayName: displayNameSchema }),
  z.strictObject({ accountId: z.uuid(), ...person }),
]);
export const WriteCaseProfileRequest = CaseProfile.extend(person);
export const WriteCaseFinancesRequest = storedFinancesSchema.extend(person);
export const ReplaceCaseSharesRequest = CaseShares.extend(person);
export const CaseRelationshipReference = z.strictObject({ relationshipId: z.uuid() });
export const AddCaseAssetRequest = z.strictObject({
  ...person,
  share: storedOwnerShareSchema,
  asset: storedAssetSchema,
});
export const UpdateCaseAssetRequest = z.strictObject({ ...owned, asset: storedAssetSchema });
export const CaseAssetReference = z.strictObject(owned);
export const SetCaseAssetOwnerRequest = z.strictObject({
  ...owned,
  ...person,
  share: storedOwnerShareSchema,
});
export const CaseAssetOwnerReference = z.strictObject({ ...owned, ...person });

export type HandOverCasePersonRequest = z.infer<typeof HandOverCasePersonRequest>;
export type AddCaseMemberRequest = z.infer<typeof AddCaseMemberRequest>;

export const LeaveCaseResponse = z.object({});

/**
 * The guided questions of every person of the case (spec 0007, R4), in flow order, with each
 * one's answer while it has one. For a person the viewer keeps, every question, an initial answer
 * another member gave counting as the answer (ADR-0045); for another person, only the questions
 * the viewer may answer for them, with the viewer's own answers and what the keeper shared. An answer has the stored shape, but for amounts, decimal strings
 * in the currency's units, and assets and relationships, which carry their IDs. The flow's
 * definitions are `questionFlow`.
 */
export const CaseQuestions = z.object({
  people: z.array(
    z.object({
      personId: z.uuid(),
      /** Whether the viewer keeps the person; otherwise their answers are answer proposals. */
      kept: z.boolean(),
      steps: z.array(
        z.object({
          id: z.enum(questionSteps),
          questions: z.array(
            z.object({
              id: z.enum(questionIds),
              answer: z.unknown().optional(),
              /**
               * Unanswered and rarely meaningful at the person's age (ADR-0036): offered apart and
               * left out of the progress.
               */
              later: z.literal(true).optional(),
              /** For a completeness question, the people it is about. */
              related: z.array(z.uuid()).optional(),
              /**
               * For the relationships question, the parent links to an adult child, whose custody is
               * not asked (ADR-0036).
               */
              withoutCustody: z.array(z.uuid()).optional(),
              /** The person of the member whose answer is shown, when it is not the keeper's own. */
              answeredBy: z.uuid().optional(),
              /**
               * For a person the viewer keeps, the other members' open proposals that do not count
               * as the answer: suggestions to accept or decline (ADR-0045).
               */
              suggestions: z
                .array(
                  z.object({
                    id: z.uuid(),
                    by: z.uuid(),
                    /** Absent when the suggestion no longer fits the question: only a decline is left. */
                    answer: z.unknown().optional(),
                  }),
                )
                .optional(),
              /**
               * For a person the viewer does not keep, the viewer's latest proposal on the
               * question; an open one is also the answer shown.
               */
              proposal: z.object({ id: z.uuid(), status: z.enum(proposalStatuses) }).optional(),
            }),
          ),
        }),
      ),
    }),
  ),
  /** The pinned countries, and the former states a citizenship may name. */
  countries: z.array(countryCodeSchema),
  formerCountries: z.array(countryCodeSchema),
  /** The ISCO-08 unit groups a work period may name (ADR-0036); their names come from i18n. */
  occupations: z.array(occupationCodeSchema),
  /** The ISCED-F 2013 fields a qualification may name; their names come from i18n. */
  studyFields: z.array(studyFieldCodeSchema),
});
export type CaseQuestions = z.infer<typeof CaseQuestions>;

/** One answer proposal (ADR-0045). */
export const AnswerProposalReference = z.strictObject({ proposalId: z.uuid() });
export type AnswerProposalReference = z.infer<typeof AnswerProposalReference>;

/** One step's answers; null is "Não sei". */
export const AnswerCaseQuestionsRequest = z.strictObject({
  ...person,
  answers: z
    .array(z.strictObject({ questionId: z.enum(questionIds), answer: z.unknown() }))
    .min(1)
    .max(questionFlow.length),
});
export type AnswerCaseQuestionsRequest = z.infer<typeof AnswerCaseQuestionsRequest>;

const view = { description: 'The case as the viewer now sees it', schema: CaseResponse };
const write = <Path extends `/case${string}`, Body extends z.ZodType>(
  path: Path,
  operationId: string,
  summary: string,
  body: Body,
) =>
  ({
    method: 'post',
    path,
    operationId,
    summary,
    body,
    response: view,
  }) as const satisfies RouteDefinition<typeof CaseResponse>;

export const getCase = {
  method: 'get',
  path: '/case',
  operationId: 'getCase',
  summary: 'The case as the viewer sees it, or null before the account is in one',
  response: view,
} as const satisfies RouteDefinition<typeof CaseResponse>;

export const createCase = write(
  '/case',
  'createCase',
  'Creates a case with the account as its first member and its own person; 409 case_exists when the account is in a case',
  CreateCaseRequest,
);
export const addCasePerson = write(
  '/case/people',
  'addCasePerson',
  'Adds a person without an account, kept by the viewer; 404 not_found outside a case, 409 case_limit past 60 people or 30 members',
  AddCasePersonRequest,
);
export const updateCasePerson = write(
  '/case/people/update',
  'updateCasePerson',
  "Renames a person the viewer keeps, or says whether they are a member; a member's own person stays one; 409 case_limit past 30 members",
  UpdateCasePersonRequest,
);
export const removeCasePerson = write(
  '/case/people/remove',
  'removeCasePerson',
  'Deletes a person without an account the viewer keeps, with their rows, owner rows and relationships, and assets left without a confirmed owner',
  CasePersonReference,
);
export const handOverCasePerson = write(
  '/case/people/hand-over',
  'handOverCasePerson',
  "Makes another member keep a person without an account the viewer keeps, and drops the person's shares, after a sensitive_settings step-up whose targets are the person and the account; 403 step_up_required",
  HandOverCasePersonRequest,
);
export const addCaseMember = write(
  '/case/members',
  'addCaseMember',
  "Adds to the viewer's case an account a confirmed invite links to the viewer and that is in no case, as a new person or taking over a person the viewer keeps who has no account, whose shares are dropped; taking over needs a sensitive_settings step-up whose targets are the person and the account (403 step_up_required). An account already in the case answers the case unchanged; 409 case_exists in another case, 409 case_limit past 60 people or 30 members",
  AddCaseMemberRequest,
);
export const writeCaseProfile = write(
  '/case/people/profile',
  'writeCaseProfile',
  'Replaces the facts and the dependence of a person the viewer keeps; dependence names people of the case other than the person; 409 case_invalid otherwise',
  WriteCaseProfileRequest,
);
export const writeCaseFinances = write(
  '/case/people/finances',
  'writeCaseFinances',
  'Replaces the incomes, and whether the assets are recorded in full, of a person the viewer keeps',
  WriteCaseFinancesRequest,
);
export const replaceCaseShares = write(
  '/case/people/shares',
  'replaceCaseShares',
  "Replaces the members who see a person's profile, finances and document checklist, for a person the viewer keeps; 409 case_invalid for an account that is not another member",
  ReplaceCaseSharesRequest,
);
export const addCaseRelationship = write(
  '/case/relationships',
  'addCaseRelationship',
  'Adds a relationship between two people of the case, one of whom the viewer keeps; 409 case_invalid for a parent cycle, a fifth parent, a fifth couple edge or an edge twice, 409 case_limit past 200',
  storedRelationshipSchema,
);
export const removeCaseRelationship = write(
  '/case/relationships/remove',
  'removeCaseRelationship',
  'Deletes a relationship one of whose people the viewer keeps',
  CaseRelationshipReference,
);
export const addCaseAsset = write(
  '/case/assets',
  'addCaseAsset',
  'Adds an asset with a confirmed owner row for a person the viewer keeps; 409 case_limit past 100 assets in the case',
  AddCaseAssetRequest,
);
export const updateCaseAsset = write(
  '/case/assets/update',
  'updateCaseAsset',
  'Replaces the fields of an asset one of whose confirmed owners the viewer keeps',
  UpdateCaseAssetRequest,
);
export const removeCaseAsset = write(
  '/case/assets/remove',
  'removeCaseAsset',
  'Deletes an asset one of whose confirmed owners the viewer keeps, with every owner row',
  CaseAssetReference,
);
export const setCaseAssetOwner = write(
  '/case/assets/owners',
  'setCaseAssetOwner',
  'Sets the share of a person the viewer keeps in an asset, or names a co-owner of an asset the viewer confirmed, whose row waits for its keeper; 409 case_limit when the shares, pending ones included, pass 1 or the asset has 12 owner rows',
  SetCaseAssetOwnerRequest,
);
export const confirmCaseAssetOwner = write(
  '/case/assets/owners/confirm',
  'confirmCaseAssetOwner',
  'Confirms the pending owner row of a person the viewer keeps',
  CaseAssetOwnerReference,
);
export const removeCaseAssetOwner = write(
  '/case/assets/owners/remove',
  'removeCaseAssetOwner',
  'Deletes, or declines, the owner row of a person the viewer keeps; an asset left without a confirmed owner goes with it',
  CaseAssetOwnerReference,
);

export const getCaseQuestions = {
  method: 'get',
  path: '/case/questions',
  operationId: 'getCaseQuestions',
  summary:
    'The guided questions of every person of the case, with the answers the viewer sees, and the countries they offer; 404 not_found outside a case',
  response: { description: 'The guided questions', schema: CaseQuestions },
} as const satisfies RouteDefinition<typeof CaseQuestions>;
export const answerCaseQuestions = write(
  '/case/questions/answers',
  'answerCaseQuestions',
  "Saves answers to the guided questions of a person the viewer keeps: facts, dependence, finances, the assets the person holds a confirmed share of (an asset the answer leaves out stays as it is; one sent as { id, dropped: true } loses the person's owner row) and their relationships' details, closing other members' answers to each question saved. For another person of the case, stores each answer as the viewer's answer proposal (no assets or relationships, no business link; \"Não sei\" or a completeness \"no\" only withdraws the viewer's own); 409 case_invalid when an answer does not fit its question, 409 case_limit as for assets",
  AnswerCaseQuestionsRequest,
);
export const acceptAnswerProposal = write(
  '/case/questions/proposals/accept',
  'acceptAnswerProposal',
  "Makes another member's open proposal the answer of a person the viewer keeps, saved as the keeper's own; 404 not_found for a proposal the viewer does not decide, 409 case_invalid when it no longer fits its question (it stays open, to decline)",
  AnswerProposalReference,
);
export const declineAnswerProposal = write(
  '/case/questions/proposals/decline',
  'declineAnswerProposal',
  "Declines another member's open proposal for a person the viewer keeps; the keeper's answer stays; 404 not_found for a proposal the viewer does not decide",
  AnswerProposalReference,
);
export const withdrawAnswerProposal = write(
  '/case/questions/proposals/withdraw',
  'withdrawAnswerProposal',
  "Deletes the viewer's own open proposal; 404 not_found for any other",
  AnswerProposalReference,
);

export const PreviewFeudoImportRequest = feudoFiguresSchema;
export const FeudoImportPreview = z.object({
  preview: feudoPreviewSchema,
  /** A digest of what the lines were matched against, which the save must name. */
  revision: z.string(),
  /** Another member's answer or suggestion on the viewer's incomes waits; saving closes it. */
  incomesProposedByOther: z.boolean(),
});
export type FeudoImportPreview = z.infer<typeof FeudoImportPreview>;
export const previewFeudoImport = {
  method: 'post',
  path: '/case/imports/feudo/preview',
  operationId: 'previewFeudoImport',
  summary:
    "Matches the lines of a Feudo summary, without institution or account names, against the viewer's own assets and incomes, saving nothing; 404 not_found outside a case",
  body: PreviewFeudoImportRequest,
  response: { description: 'What each line would do', schema: FeudoImportPreview },
} as const satisfies RouteDefinition<typeof FeudoImportPreview>;
export const importFeudoSummary = write(
  '/case/imports/feudo',
  'importFeudoSummary',
  "Saves the confirmed lines of a Feudo summary on the viewer's own person, as assets and incomes, and links each to its line; never sets that the assets are recorded in full; 409 case_invalid when the finances changed since the preview or a line names what the file does not hold, 409 case_limit as for assets and past the most incomes a person holds",
  feudoConfirmationSchema,
);

/**
 * The case read back as sentences (spec 0007, R5): each a kind with typed values and the case's
 * person IDs, worded by the client, and the question that sets it, asked of the first person in
 * `about` the viewer keeps.
 */
export const CasePlayback = z.object({ sentences: z.array(sentenceSchema) });
export type CasePlayback = z.infer<typeof CasePlayback>;

export const getCasePlayback = {
  method: 'get',
  path: '/case/playback',
  operationId: 'getCasePlayback',
  summary:
    'The case as the viewer sees it, read back as sentences; a profile or finances not shared with the viewer reads as not shared, never as unanswered; 60 per hour per session (429 rate_limited); 404 not_found outside a case',
  response: { description: 'The case read back', schema: CasePlayback },
} as const satisfies RouteDefinition<typeof CasePlayback>;

export const CostTotal = costTotalSchema;

/** One route for one principal, as `shownRouteResult` in the domain lays it out (spec 0007, R6). */
export const RouteResult = shownRouteResultSchema(z.uuid());
export type RouteResult = z.infer<typeof RouteResult>;

const decisiveQuestion = z.object({
  personId: z.uuid(),
  question: z.enum(questionIds),
  decides: z.int().min(1),
  kept: z.boolean(),
});

export const CaseEvaluations = z.object({
  /** The date versions were selected and facts computed at: today in São Paulo. */
  rulesAsOf: calendarDateSchema,
  engineCommit: z.string().max(64),
  results: z.array(RouteResult),
  /** Only the questions that change an answer, the most decisive first. */
  questions: z.array(decisiveQuestion),
  /** Those the guided questions leave for later at the person's age (ADR-0036). */
  laterQuestions: z.array(decisiveQuestion),
});
export type CaseEvaluations = z.infer<typeof CaseEvaluations>;

export const getCaseEvaluations = {
  method: 'get',
  path: '/case/evaluations',
  operationId: 'getCaseEvaluations',
  summary:
    'Every route evaluated for each member of the case as principal, from what the viewer sees, with only the questions that change an answer; nothing is stored; 60 per hour per session (429 rate_limited); 404 not_found outside a case',
  response: { description: 'The evaluations', schema: CaseEvaluations },
} as const satisfies RouteDefinition<typeof CaseEvaluations>;

const dependsOn = z
  .array(z.object({ personId: z.uuid(), question: z.enum(questionIds), kept: z.boolean() }))
  .max(maxCasePeople * questionIds.length);

/** Where to get a document in a country whose citizenship the person holds (ADR-0039). */
export const DocumentGuideView = z.object({
  country: countryCodeSchema,
  onlineUrl: z
    .url({ protocol: /^https$/ })
    .max(2000)
    .nullable(),
  /** In the issuing country's currency, as units. */
  cost: z.object({ min: unitsMoneySchema, max: unitsMoneySchema }).nullable(),
  leadTime: z
    .object({ min: durationSchema, max: durationSchema, businessDays: z.boolean() })
    .nullable(),
  sources: z.array(plainSourceSchema.pick({ url: true, title: true, verifiedAt: true })).max(5),
});
export type DocumentGuideView = z.infer<typeof DocumentGuideView>;

/** A keeper's mark on one item for one person (spec #519). */
export const ChecklistMarkView = z.object({
  state: z.enum(markStates),
  /** A vault document is linked to the item. */
  linked: z.boolean(),
  /** The linked document, only for the account that owns it. */
  vaultDocumentId: z.uuid().nullable(),
});
export type ChecklistMarkView = z.infer<typeof ChecklistMarkView>;

/** One document a route version asks for, as it reads for one person or for the unit. */
export const DocumentItemView = z.object({
  documentId: slugSchema,
  title: shownTitleSchema,
  original: originalTitleSchema,
  /** The open document kind the guides share, such as `birth_certificate`. */
  kind: tagSchema,
  /** `unknown` when its condition reads a fact the viewer's case lacks: "may apply". */
  applies: z.union([z.literal(true), z.literal('unknown')]),
  /** Null where the sources do not say: Arca does not know, never "not needed". */
  apostille: z.boolean().nullable(),
  translation: tagSchema.nullable(),
  validity: durationSchema.nullable(),
  note: shownTitleSchema.nullable(),
  noteOriginal: originalTitleSchema,
  sources: shownSourcesSchema,
  /** For an item that may apply, the questions that would settle it. */
  dependsOn,
  /** Empty when no guide covers the kind for the person's citizenships. */
  guides: z.array(DocumentGuideView).max(10),
  /** The keeper's mark; null when unmarked or when the viewer may not see the list's marks. */
  mark: ChecklistMarkView.nullable(),
});
export type DocumentItemView = z.infer<typeof DocumentItemView>;

/** Of the items a list shows, how many its keeper marked as had; computed in code. */
const ChecklistProgress = z.object({ had: z.int().min(0), total: z.int().min(0) });

/** One list's items with what the viewer may do with its marks. */
const ChecklistList = z.object({
  /** The viewer keeps the list's person (the principal, for the unit), so marks it. */
  editable: z.boolean(),
  /** The viewer keeps the person, or the keeper shared the person's checklist with the viewer. */
  marksShown: z.boolean(),
  /** Null when the marks are not shown. */
  progress: ChecklistProgress.nullable(),
  items: z.array(DocumentItemView).max(100),
});

/** Marks a person may hold on one route, past which a new one answers 409 case_limit. */
export const maxChecklistMarks = 200;

/** Marks the viewer sees on items the version in effect no longer lists. */
const NoLongerAsked = z
  .array(
    z.object({
      personId: z.uuid(),
      documentId: slugSchema,
      /** From the newest earlier version that listed it; null when none did. */
      title: shownTitleSchema.nullable(),
      original: originalTitleSchema,
      /** The viewer keeps the person, so may take the mark off. */
      editable: z.boolean(),
      mark: ChecklistMarkView,
    }),
  )
  .max(maxCasePeople * maxChecklistMarks);

export const RouteDocuments = z.object({
  routeId: routeIdSchema,
  principalId: z.uuid(),
  /** The version in effect: active, waiting for activation (ADR-0014), or none. */
  status: z.enum(['active', 'pending_activation', 'unavailable']),
  route: shownRouteSchema,
  version: z.object({ number: z.int().min(1) }).nullable(),
  newerProposedVersion: z.object({ number: z.int().min(1), from: calendarDateSchema }).nullable(),
  /**
   * Null unless a version is active. `not_covered` when it has no document list, so Arca does
   * not know them yet and every mark is no longer asked; a `listed` one with no items asks for
   * none.
   */
  documents: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('not_covered'), noLongerAsked: NoLongerAsked }),
      z.object({
        kind: z.literal('listed'),
        /** The version's list is empty: the route asks for no documents, of anyone. */
        asksNone: z.boolean(),
        /** The principal, then dependents, then possible dependents. */
        people: z
          .array(
            ChecklistList.extend({
              personId: z.uuid(),
              role: z.enum(['principal', 'dependent', 'possible_dependent']),
            }),
          )
          .max(maxCasePeople),
        /** What the unit hands in once, such as proof of means, marked on the principal. */
        unit: ChecklistList,
        /** Over every list; null when some list's marks are not shown. */
        progress: ChecklistProgress.nullable(),
        noLongerAsked: NoLongerAsked,
      }),
    ])
    .nullable(),
});
export type RouteDocuments = z.infer<typeof RouteDocuments>;

export const RouteDocumentsQuery = z.object({
  routeId: routeIdSchema,
  /** A case member, as the principal whose unit the checklist covers. */
  principalId: z.uuid(),
});

export const getRouteDocuments = {
  method: 'get',
  path: '/case/documents',
  operationId: 'getRouteDocuments',
  summary:
    "A route's document checklist for one member of the case as principal, from what the viewer sees and the version in effect: each person's items and the unit's, with sources, where to get each in a country whose citizenship the person holds, and the marks the viewer may see, with progress and the marks on items no longer asked; 600 per hour per session (429 rate_limited); 404 not_found outside a case or for a principal who is not a member",
  query: RouteDocumentsQuery,
  response: { description: 'The document checklist', schema: RouteDocuments },
} as const satisfies RouteDefinition<typeof RouteDocuments>;

export const SetChecklistMarkRequest = z.strictObject({
  routeId: routeIdSchema,
  /** A person the viewer keeps; for an item of the unit, its principal. */
  personId: z.uuid(),
  documentId: slugSchema,
  /** Null clears the mark and its link; the vault document stays, under its countries. */
  mark: z
    .strictObject({
      state: z.enum(markStates),
      /** One of the viewer's own confirmed vault documents; only with `had`. */
      vaultDocumentId: z.uuid().nullable(),
    })
    .refine(({ state, vaultDocumentId }) => vaultDocumentId === null || state === 'had', {
      message: 'Only a document marked as had links a vault document',
    })
    .nullable(),
});
export type SetChecklistMarkRequest = z.infer<typeof SetChecklistMarkRequest>;

export const setChecklistMark = {
  method: 'post',
  path: '/case/documents/marks',
  operationId: 'setChecklistMark',
  summary:
    "Sets or clears the viewer's mark on one document item of a route, for a person the viewer keeps, keyed on the item's ID; linking one of the viewer's own confirmed vault documents files it under the route's country in the same request and needs the session's vault_unlock window (403 step_up_required); unlinking leaves the document and its countries; the route needs an active version in effect. 300 writes per hour per account (429 rate_limited); 404 not_found outside a case, for a person the viewer does not keep, a route with no active version or a vault document that is not the viewer's; 409 case_limit past 200 marks for a person on one route",
  body: SetChecklistMarkRequest,
  response: { description: 'Set', schema: z.object({}) },
} as const satisfies RouteDefinition;

/** Why a member thinks a requirement may be wrong (spec 0007, R8). */
export const ruleReportReasons = [
  'outdated',
  'wrong_amount',
  'wrong_condition',
  'source_mismatch',
  'other',
] as const;

export const ReportRuleRequest = z.strictObject({
  routeId: routeIdSchema,
  versionNumber: z.int().min(1).max(1_000_000),
  requirementId: slugSchema,
  reason: z.enum(ruleReportReasons),
  note: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^\P{Cc}*$/u)
    .optional(),
});
export type ReportRuleRequest = z.infer<typeof ReportRuleRequest>;

export const reportRule = {
  method: 'post',
  path: '/case/rule-reports',
  operationId: 'reportRule',
  summary:
    "Reports a requirement of the viewer's own results as possibly wrong, with a reason and an optional note; 20 per account per day (429 rate_limited); 404 not_found when the viewer's evaluation holds no such requirement",
  body: ReportRuleRequest,
  response: { description: 'Reported', schema: z.object({}) },
} as const satisfies RouteDefinition;

export const leaveCase = {
  method: 'post',
  path: '/case/leave',
  operationId: 'leaveCase',
  summary:
    'Leaves the case after a sensitive_settings step-up with no target, deleting every person the account keeps with their rows, and the case with its last member; 403 step_up_required, 404 not_found outside a case',
  body: z.object({}),
  response: { description: 'Left', schema: LeaveCaseResponse },
} as const satisfies RouteDefinition<typeof LeaveCaseResponse>;

/** The step-up action of a hand-over: the person, then the new keeper. */
export function handOverCasePersonAction({ personId, accountId }: HandOverCasePersonRequest) {
  return { action: handOverCasePerson.operationId, targets: [personId, accountId] };
}

/** The step-up action of an account taking over a person, when it does: the person, then the account. */
export function addCaseMemberAction(request: AddCaseMemberRequest) {
  return 'personId' in request
    ? { action: addCaseMember.operationId, targets: [request.personId, request.accountId] }
    : undefined;
}

/** The step-up action of leaving the case. */
export const leaveCaseAction = { action: leaveCase.operationId, targets: [] };

/** The most a member may write for one draft (spec 0008, R3). */
export const maxIntakeTextLength = 4_000;

/** A member's own text about the family, as the intake draft and the family brief take it. */
export const intakeTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(maxIntakeTextLength)
  // Masking normalizes to NFKC, which can grow a text many times over (U+FDFA is 18 letters).
  .refine((text) => text.normalize('NFKC').length <= maxIntakeTextLength, {
    message: `At most ${String(maxIntakeTextLength)} characters`,
  });

export const CaseIntakeDraftRequest = z.strictObject({ text: intakeTextSchema });
export type CaseIntakeDraftRequest = z.infer<typeof CaseIntakeDraftRequest>;

/**
 * A draft of guided answers from the member's own words, holding only what the case takes: the
 * facts a person lacks, the list entries and edges it adds, and the details a stored edge lacks.
 * Nothing is written (spec 0008, R3). A known person is named by their case ID, the writer by
 * their own person's, a new one as `n1`, `n2` …
 */
export const CaseIntakeDraftResponse = z.object({ draft: caseIntakeDraftSchema });
export type CaseIntakeDraftResponse = z.infer<typeof CaseIntakeDraftResponse>;

export const draftCaseIntake = {
  method: 'post',
  path: '/case/intake/draft',
  operationId: 'draftCaseIntake',
  summary:
    "Sends the member's own description, with known names and number-shaped data masked, to the extraction model and answers a draft of guided answers to review; this route stores nothing of the text or the reply. 10 per account per day and 3 per minute (429 rate_limited); 404 not_found outside a case; 502 intake_unparsable or intake_failed; 503 intake_unavailable when no model can be reached; 504 intake_timeout",
  body: CaseIntakeDraftRequest,
  response: { description: 'The proposed draft', schema: CaseIntakeDraftResponse },
} as const satisfies RouteDefinition<typeof CaseIntakeDraftResponse>;

export const caseRoutes = {
  getCase,
  createCase,
  addCasePerson,
  updateCasePerson,
  removeCasePerson,
  handOverCasePerson,
  addCaseMember,
  writeCaseProfile,
  writeCaseFinances,
  replaceCaseShares,
  addCaseRelationship,
  removeCaseRelationship,
  addCaseAsset,
  updateCaseAsset,
  removeCaseAsset,
  setCaseAssetOwner,
  confirmCaseAssetOwner,
  removeCaseAssetOwner,
  getCaseQuestions,
  answerCaseQuestions,
  previewFeudoImport,
  importFeudoSummary,
  acceptAnswerProposal,
  declineAnswerProposal,
  withdrawAnswerProposal,
  getCasePlayback,
  getCaseEvaluations,
  getRouteDocuments,
  setChecklistMark,
  reportRule,
  draftCaseIntake,
  leaveCase,
} as const;

export {
  type ChoiceSet,
  type FieldInput,
  type Question,
  type QuestionField,
  type QuestionId,
  type QuestionInput,
  type QuestionStep,
  type Sentence,
  type SentenceKind,
  answerCanBeUnknown,
  choiceSets,
  currencyCodes,
  languageCodes,
  questionFlow,
  questionSteps,
  unionQuestionsFromAge,
  bestRouteStatus,
  routeCountry,
} from '@arca/domain';
