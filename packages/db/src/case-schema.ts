import { sql, type SQL } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { document as vaultDocument } from './vault-schema.js';

/**
 * The case (spec 0007, R1): who is in it, the people it describes, their facts and who may see
 * them. Every table is under forced row-level security for `app_api`, keyed on the request
 * identity. People and relationships are visible to the case's members; a person's profile and
 * finances only to the account that keeps the person and to whom it shared them with. Every
 * reference from one person to another is a row whose foreign keys cascade, never an ID inside
 * JSON. Writes that cross keepers, and the checks that span rows a writer may not see, run in the
 * `SECURITY DEFINER` functions of the `cases_definer` role, which cannot log in.
 */
export const cases = pgSchema('cases');

const identity = sql`nullif(current_setting('app.account_id', true), '')::uuid`;
const isIdentity = (accountId: unknown): SQL => sql`${accountId} = ${identity}`;

/** The one reviewed membership check; a policy on `member` cannot query `member` itself. */
const isMember = (caseId: unknown): SQL => sql`cases.is_member(${caseId})`;

/** Whether the identity keeps the person. */
const keeps = (personId: unknown): SQL =>
  sql`EXISTS (SELECT 1 FROM ${person} WHERE ${person.id} = ${personId} AND ${isIdentity(person.keeperAccountId)})`;

/** Whether the report's author shared it with the identity (#568). */
const grantedReport = (reportId: unknown): SQL =>
  sql`EXISTS (SELECT 1 FROM ${reportGrant} WHERE ${reportGrant.reportId} = ${reportId} AND ${isIdentity(reportGrant.accountId)})`;

/** Whether the person's keeper shared that scope of the person with the identity. */
const sharedWith = (personId: unknown, scope: (typeof shareScopes)[number]): SQL =>
  sql`EXISTS (SELECT 1 FROM ${share} WHERE ${share.personId} = ${personId} AND ${isIdentity(share.granteeAccountId)} AND ${share.scope} = ${sql.raw(`'${scope}'`)})`;

/** A JSON value of the given type and at most `bytes` long. */
const jsonShape = (name: string, column: unknown, type: 'object' | 'array', bytes: number) =>
  check(
    name,
    sql`jsonb_typeof(${column}) = ${sql.raw(`'${type}'`)} AND octet_length(${column}::text) <= ${sql.raw(String(bytes))}`,
  );

/** `app_jobs` erases the identity's own rows (spec 0004 R9); the registry guard checks the form. */
function erasedByJobs(table: string, accountId: unknown) {
  return [
    pgPolicy(`${table}_select_own_by_jobs`, {
      for: 'select',
      to: 'app_jobs',
      using: isIdentity(accountId),
    }),
    pgPolicy(`${table}_delete_own_by_jobs`, {
      for: 'delete',
      to: 'app_jobs',
      using: isIdentity(accountId),
    }),
  ];
}

/**
 * `cases_definer`'s access to a table: its functions name every row they touch, and check the
 * identity themselves, so its policies admit every row.
 */
function byDefiner(
  table: string,
  commands: readonly ('select' | 'insert' | 'update' | 'delete')[],
) {
  return commands.map((command) =>
    pgPolicy(`${table}_${command}_by_definer`, {
      for: command,
      to: 'cases_definer',
      ...(command === 'insert' ? {} : { using: sql`true` }),
      ...(command === 'insert' || command === 'update' ? { withCheck: sql`true` } : {}),
    }),
  );
}

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/** A case: its ID and when it began. It holds no personal data and ends with its last member. */
export const caseFile = cases.table(
  'case_file',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: createdAt(),
  },
  (table) => [
    pgPolicy('case_file_select_member', {
      for: 'select',
      to: 'app_api',
      using: isMember(table.id),
    }),
    ...byDefiner('case_file', ['select', 'insert', 'delete']),
  ],
);

/** An account in a case; one case per account in this slice. */
export const member = cases.table(
  'member',
  {
    accountId: uuid('account_id').primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => caseFile.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('member_case_id_account_id_key').on(table.caseId, table.accountId),
    pgPolicy('member_select_member', {
      for: 'select',
      to: 'app_api',
      using: isMember(table.caseId),
    }),
    // A member leaves the case by deleting their own row; the cascades take what they keep.
    pgPolicy('member_delete_self', {
      for: 'delete',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    // `is_member` names the identity itself; the empty-case cleanup needs every member of a case.
    ...byDefiner('member', ['select', 'insert']),
    ...erasedByJobs('member', table.accountId),
  ],
);

/**
 * Someone the case describes: a member, or a relative outside it such as a grandparent. The keeper
 * is a member of the same case, so a member who leaves takes the people they keep with them.
 */
export const person = cases.table(
  'person',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => caseFile.id, { onDelete: 'cascade' }),
    keeperAccountId: uuid('keeper_account_id').notNull(),
    /** The person's own account, when they have one; they then keep themselves. */
    accountId: uuid('account_id').unique('person_account_id_key'),
    displayName: text('display_name').notNull(),
    /** A member of the case, whom results are computed for, or a relative outside it. */
    caseMember: boolean('case_member').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      name: 'person_keeper_fkey',
      columns: [table.caseId, table.keeperAccountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    unique('person_id_case_id_key').on(table.id, table.caseId),
    index('person_case_id_idx').on(table.caseId),
    index('person_keeper_account_id_idx').on(table.keeperAccountId),
    check(
      'person_display_name_length',
      sql`char_length(${table.displayName}) BETWEEN 1 AND 80 AND ${table.displayName} = btrim(${table.displayName})`,
    ),
    check(
      'person_keeps_own_account',
      sql`${table.accountId} IS NULL OR (${table.accountId} = ${table.keeperAccountId} AND ${table.caseMember})`,
    ),
    pgPolicy('person_select_member', {
      for: 'select',
      to: 'app_api',
      using: isMember(table.caseId),
    }),
    // A person with an account joins through `cases_definer`; a keeper adds only people without one.
    pgPolicy('person_insert_keeper', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.keeperAccountId)} AND ${table.accountId} IS NULL`,
    }),
    pgPolicy('person_update_keeper', {
      for: 'update',
      to: 'app_api',
      using: isIdentity(table.keeperAccountId),
      withCheck: isIdentity(table.keeperAccountId),
    }),
    // A member's own person goes only when the member leaves, by deleting their member row.
    pgPolicy('person_delete_keeper', {
      for: 'delete',
      to: 'app_api',
      using: sql`${isIdentity(table.keeperAccountId)} AND ${table.accountId} IS NULL`,
    }),
    ...byDefiner('person', ['select', 'insert', 'update']),
    ...erasedByJobs('person', table.keeperAccountId),
  ],
);

/** The person, in the same case as the row; deleting the person deletes the row. */
const personRow = (columns: [AnyPgColumn, AnyPgColumn], name: string) =>
  foreignKey({ name, columns, foreignColumns: [person.id, person.caseId] }).onDelete('cascade');

/**
 * A person's facts (the domain `personSchema` without incomes, dependence and the assets marker),
 * as the storage schema in `packages/domain` validates them, and whether dependence was answered.
 */
export const personProfile = cases.table(
  'person_profile',
  {
    personId: uuid('person_id')
      .primaryKey()
      .references(() => person.id, { onDelete: 'cascade' }),
    facts: jsonb('facts').notNull(),
    dependenceAnswered: boolean('dependence_answered').notNull().default(false),
    /** The guided questions the keeper saved, "Não sei" and "no" included (ADR-0045). */
    answeredQuestions: text('answered_questions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    updatedAt: updatedAt(),
  },
  (table) => [
    jsonShape('person_profile_facts_shape', table.facts, 'object', 32768),
    pgPolicy('person_profile_select_keeper_or_shared', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${sharedWith(table.personId, 'profile')}`,
    }),
    ...keeperWrites('person_profile', table.personId, ['insert', 'update', 'delete']),
  ],
);

/** A person's incomes (absent when unknown) and whether their assets are recorded in full. */
export const personFinances = cases.table(
  'person_finances',
  {
    personId: uuid('person_id')
      .primaryKey()
      .references(() => person.id, { onDelete: 'cascade' }),
    incomes: jsonb('incomes'),
    assetsRecordedInFull: boolean('assets_recorded_in_full').notNull().default(false),
    updatedAt: updatedAt(),
  },
  (table) => [
    jsonShape('person_finances_incomes_shape', table.incomes, 'array', 8192),
    pgPolicy('person_finances_select_keeper_or_shared', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${sharedWith(table.personId, 'finances')}`,
    }),
    ...keeperWrites('person_finances', table.personId, ['insert', 'update', 'delete']),
  ],
);

/** One `app_api` policy per command, each holding only when `allowed` does. */
function writePolicies(
  table: string,
  allowed: SQL,
  commands: readonly ('insert' | 'update' | 'delete')[],
) {
  return commands.map((command) =>
    pgPolicy(`${table}_${command}_keeper`, {
      for: command,
      to: 'app_api',
      ...(command === 'insert' ? { withCheck: allowed } : { using: allowed }),
      ...(command === 'update' ? { withCheck: allowed } : {}),
    }),
  );
}

/** Writes by the keeper of the row's person only. */
function keeperWrites(
  table: string,
  personId: unknown,
  commands: readonly ('insert' | 'update' | 'delete')[],
) {
  return writePolicies(table, keeps(personId), commands);
}

/** A person depends financially on another person of the same case. */
export const dependence = cases.table(
  'dependence',
  {
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    dependsOnId: uuid('depends_on_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'dependence_pkey', columns: [table.personId, table.dependsOnId] }),
    personRow([table.personId, table.caseId], 'dependence_person_fkey'),
    personRow([table.dependsOnId, table.caseId], 'dependence_depends_on_fkey'),
    index('dependence_depends_on_id_idx').on(table.dependsOnId),
    check('dependence_two_people', sql`${table.personId} <> ${table.dependsOnId}`),
    pgPolicy('dependence_select_keeper_or_shared', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${sharedWith(table.personId, 'profile')}`,
    }),
    ...keeperWrites('dependence', table.personId, ['insert', 'delete']),
  ],
);

export const assetKinds = [
  'cash',
  'investment',
  'real_estate',
  'business',
  'retirement',
  'vehicle',
  'other',
] as const;

/**
 * An asset of one or more people of the case. It is visible with any owner row the reader sees,
 * written by the keeper of a confirmed owner, and deleted, with any pending owner rows, when its
 * last confirmed owner row goes. `cases_definer` creates it together with its first owner row.
 */
export const asset = cases.table(
  'asset',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => caseFile.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    valueAmount: bigint('value_amount', { mode: 'bigint' }).notNull(),
    valueCurrency: text('value_currency').notNull(),
    valuedAt: date('valued_at').notNull(),
    liquid: boolean('liquid'),
    /** A date, partial or whole, or `none`; absent when unknown. */
    sold: text('sold'),
    /** A business's seat, as a country code; null otherwise or when unknown. */
    country: text('country'),
    /** Since when a business operates, a date partial or whole; null otherwise or when unknown. */
    operatingSince: text('operating_since'),
    /** How many people a business employs; null otherwise or when unknown. */
    employees: integer('employees'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('asset_id_case_id_key').on(table.id, table.caseId),
    index('asset_case_id_idx').on(table.caseId),
    check(
      'asset_kind',
      sql`${table.kind} IN (${sql.raw(assetKinds.map((kind) => `'${kind}'`).join(', '))})`,
    ),
    check('asset_value_amount', sql`${table.valueAmount} >= 0`),
    check('asset_value_currency', sql`${table.valueCurrency} ~ '^[A-Z]{3}$'`),
    check(
      'asset_sold',
      sql`${table.sold} = 'none' OR ${table.sold} ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'`,
    ),
    check('asset_country', sql`${table.country} ~ '^([A-Z]{2}|[A-Z]{4})$'`),
    check(
      'asset_operating_since',
      sql`${table.operatingSince} ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'`,
    ),
    check('asset_employees', sql`${table.employees} BETWEEN 0 AND 10000000`),
    check(
      'asset_business_fields',
      sql`${table.kind} = 'business' OR (${table.country} IS NULL AND ${table.operatingSince} IS NULL AND ${table.employees} IS NULL)`,
    ),
    pgPolicy('asset_select_owner_visible', {
      for: 'select',
      to: 'app_api',
      using: sql`EXISTS (SELECT 1 FROM ${ownerRows} WHERE ${ownerRow('asset_id')} = ${table.id})`,
    }),
    pgPolicy('asset_update_confirmed_keeper', {
      for: 'update',
      to: 'app_api',
      using: keepsConfirmedOwner(table.id),
      withCheck: keepsConfirmedOwner(table.id),
    }),
    pgPolicy('asset_delete_confirmed_keeper', {
      for: 'delete',
      to: 'app_api',
      using: keepsConfirmedOwner(table.id),
    }),
    ...byDefiner('asset', ['select', 'insert', 'delete']),
  ],
);

// `asset_owner` refers to `asset`, so `asset`'s policies name it in SQL rather than by its table
// object, which TypeScript cannot type while the two definitions refer to each other.
const ownerRows = sql.raw('"cases"."asset_owner"');
const ownerRow = (column: 'asset_id' | 'person_id' | 'confirmed') =>
  sql.raw(`"cases"."asset_owner"."${column}"`);

/** Whether the identity keeps a confirmed owner of the asset. */
function keepsConfirmedOwner(assetId: unknown): SQL {
  return sql`EXISTS (SELECT 1 FROM ${ownerRows} WHERE ${ownerRow('asset_id')} = ${assetId} AND ${ownerRow('confirmed')} AND ${keeps(ownerRow('person_id'))})`;
}

/**
 * A person's share of an asset. Another keeper may name the person as a co-owner, which leaves the
 * row pending until the person's keeper confirms it; the engine counts confirmed rows only.
 */
export const assetOwner = cases.table(
  'asset_owner',
  {
    caseId: uuid('case_id').notNull(),
    assetId: uuid('asset_id').notNull(),
    personId: uuid('person_id').notNull(),
    share: numeric('share', { precision: 7, scale: 6 }).notNull(),
    confirmed: boolean('confirmed').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'asset_owner_pkey', columns: [table.assetId, table.personId] }),
    foreignKey({
      name: 'asset_owner_asset_fkey',
      columns: [table.assetId, table.caseId],
      foreignColumns: [asset.id, asset.caseId],
    }).onDelete('cascade'),
    personRow([table.personId, table.caseId], 'asset_owner_person_fkey'),
    index('asset_owner_person_id_idx').on(table.personId),
    check('asset_owner_share', sql`${table.share} > 0 AND ${table.share} <= 1`),
    pgPolicy('asset_owner_select_keeper_or_shared', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${sharedWith(table.personId, 'finances')}`,
    }),
    // The keeper confirms a pending row; adding rows and changing shares go through the definer.
    pgPolicy('asset_owner_update_keeper', {
      for: 'update',
      to: 'app_api',
      using: keeps(table.personId),
      withCheck: sql`${keeps(table.personId)} AND ${table.confirmed}`,
    }),
    pgPolicy('asset_owner_delete_keeper', {
      for: 'delete',
      to: 'app_api',
      using: keeps(table.personId),
    }),
    ...byDefiner('asset_owner', ['select', 'insert', 'update']),
  ],
);

export const relationshipKinds = ['spouse', 'partner', 'parent'] as const;

/**
 * One edge of the domain `relationshipSchema`. For `parent`, `from` is the parent and `to` the
 * child; a couple edge has no direction. The edge's dates and details are in `details`.
 */
export const relationship = cases.table(
  'relationship',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id').notNull(),
    kind: text('kind').notNull(),
    fromPersonId: uuid('from_person_id').notNull(),
    toPersonId: uuid('to_person_id').notNull(),
    details: jsonb('details')
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (table) => [
    personRow([table.fromPersonId, table.caseId], 'relationship_from_person_fkey'),
    personRow([table.toPersonId, table.caseId], 'relationship_to_person_fkey'),
    index('relationship_case_id_idx').on(table.caseId),
    index('relationship_from_person_id_idx').on(table.fromPersonId),
    index('relationship_to_person_id_idx').on(table.toPersonId),
    check(
      'relationship_kind',
      sql`${table.kind} IN (${sql.raw(relationshipKinds.map((kind) => `'${kind}'`).join(', '))})`,
    ),
    check('relationship_two_people', sql`${table.fromPersonId} <> ${table.toPersonId}`),
    jsonShape('relationship_details_shape', table.details, 'object', 1024),
    pgPolicy('relationship_select_member', {
      for: 'select',
      to: 'app_api',
      using: isMember(table.caseId),
    }),
    ...writePolicies(
      'relationship',
      sql`${keeps(table.fromPersonId)} OR ${keeps(table.toPersonId)}`,
      ['insert', 'update', 'delete'],
    ),
  ],
);

export const shareScopes = ['profile', 'finances', 'checklist'] as const;

/** The keeper lets a member of the case see a person's profile or finances. */
export const share = cases.table(
  'share',
  {
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    granteeAccountId: uuid('grantee_account_id').notNull(),
    scope: text('scope').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: 'share_pkey',
      columns: [table.personId, table.granteeAccountId, table.scope],
    }),
    personRow([table.personId, table.caseId], 'share_person_fkey'),
    // A member who leaves loses every share at once.
    foreignKey({
      name: 'share_grantee_fkey',
      columns: [table.caseId, table.granteeAccountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('share_grantee_account_id_idx').on(table.granteeAccountId),
    check(
      'share_scope',
      sql`${table.scope} IN (${sql.raw(shareScopes.map((scope) => `'${scope}'`).join(', '))})`,
    ),
    pgPolicy('share_select_keeper_or_grantee', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${isIdentity(table.granteeAccountId)}`,
    }),
    ...keeperWrites('share', table.personId, ['insert', 'delete']),
    // A hand-over drops the person's shares, so the new keeper decides who sees their data.
    ...byDefiner('share', ['select', 'delete']),
  ],
);

export const ruleReportReasons = [
  'outdated',
  'wrong_amount',
  'wrong_condition',
  'source_mismatch',
  'other',
] as const;

const ruleReportStates = ['open', 'closed'] as const;

const inList = (column: unknown, values: readonly string[]) =>
  sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`;

/**
 * A member's report that a requirement shown in their results may be wrong (spec 0007, R8). Only
 * the reporter sees it; admins see open reports counted per requirement through a definer
 * function that returns no note, case or reporter. Deleted with the reporter's membership, or 365
 * days after it was made.
 */
export const ruleReport = cases.table(
  'rule_report',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id').notNull(),
    reporterAccountId: uuid('reporter_account_id').notNull(),
    routeId: text('route_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    requirementId: text('requirement_id').notNull(),
    reason: text('reason').notNull(),
    note: text('note'),
    state: text('state').notNull().default('open'),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (table) => [
    // A member who leaves takes their reports with them.
    foreignKey({
      name: 'rule_report_reporter_fkey',
      columns: [table.caseId, table.reporterAccountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('rule_report_reporter_account_id_idx').on(table.reporterAccountId),
    index('rule_report_open_idx')
      .on(table.routeId, table.versionNumber, table.requirementId)
      .where(sql`${table.state} = 'open'`),
    check('rule_report_reason', inList(table.reason, ruleReportReasons)),
    check('rule_report_state', inList(table.state, ruleReportStates)),
    check(
      'rule_report_closed_at',
      sql`(${table.state} = 'closed') = (${table.closedAt} IS NOT NULL)`,
    ),
    check('rule_report_note_length', sql`char_length(${table.note}) BETWEEN 1 AND 500`),
    check(
      'rule_report_route_id_format',
      sql`${table.routeId} ~ '^[a-z]{2}-[a-z0-9][a-z0-9-]{0,62}$'`,
    ),
    check('rule_report_version_number_positive', sql`${table.versionNumber} > 0`),
    check(
      'rule_report_requirement_id_format',
      sql`${table.requirementId} ~ '^[a-z0-9][a-z0-9-]{0,63}$'`,
    ),
    pgPolicy('rule_report_select_reporter', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.reporterAccountId),
    }),
    pgPolicy('rule_report_insert_reporter', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.reporterAccountId)} AND ${isMember(table.caseId)}`,
    }),
    ...erasedByJobs('rule_report', table.reporterAccountId),
    // Admins read the open reports and close them only through the definer functions.
    ...byDefiner('rule_report', ['select', 'update']),
  ],
);

/**
 * One member's destination comparison preferences (ADR-0026): weights, ratings, own criteria and
 * hidden countries, as JSON the domain's schema validates. Only the member reads or writes it;
 * the names of own criteria are case data, never logged and never sent to a model. Deleted with
 * the membership, or by erasure.
 */
export const comparisonPreferences = cases.table(
  'comparison_preferences',
  {
    accountId: uuid('account_id').primaryKey(),
    caseId: uuid('case_id').notNull(),
    preferences: jsonb('preferences').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // A member who leaves takes their preferences with them.
    foreignKey({
      name: 'comparison_preferences_member_fkey',
      columns: [table.caseId, table.accountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    jsonShape('comparison_preferences_shape', table.preferences, 'object', 65536),
    pgPolicy('comparison_preferences_select_own', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    pgPolicy('comparison_preferences_insert_own', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.accountId)} AND ${isMember(table.caseId)}`,
    }),
    pgPolicy('comparison_preferences_update_own', {
      for: 'update',
      to: 'app_api',
      using: isIdentity(table.accountId),
      withCheck: isIdentity(table.accountId),
    }),
    ...erasedByJobs('comparison_preferences', table.accountId),
  ],
);

/**
 * One member's family brief (ADR-0043): their own text about the family and what it wants. Only
 * its author reads, writes or deletes it; no other member and no admin sees it. It is under
 * row-level security rather than vault encryption, because the API reads it to send a masked copy
 * to the model when its author asks. Deleted with the membership, or by erasure.
 */
export const familyBrief = cases.table(
  'family_brief',
  {
    accountId: uuid('account_id').primaryKey(),
    caseId: uuid('case_id').notNull(),
    text: text('text').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // A member who leaves takes their brief with them.
    foreignKey({
      name: 'family_brief_member_fkey',
      columns: [table.caseId, table.accountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    // The intake's cap (spec 0008, R3); the API holds the NFKC form to it too.
    check('family_brief_text_length', sql`char_length(${table.text}) BETWEEN 1 AND 4000`),
    pgPolicy('family_brief_select_own', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    pgPolicy('family_brief_insert_own', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.accountId)} AND ${isMember(table.caseId)}`,
    }),
    pgPolicy('family_brief_update_own', {
      for: 'update',
      to: 'app_api',
      using: isIdentity(table.accountId),
      withCheck: isIdentity(table.accountId),
    }),
    pgPolicy('family_brief_delete_own', {
      for: 'delete',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    ...erasedByJobs('family_brief', table.accountId),
  ],
);

/** The styles a family report is shown in, as `@arca/domain` names them; the list only grows. */
export const reportStyles = ['dossier', 'dashboard', 'journey'] as const;

/**
 * One family report (spec #560, ticket #564): a dated document a member asked for, frozen when
 * written, with the date, model, prompt version, token usage and dropped-item count of its call
 * and a fingerprint per move. Its author reads or deletes it, and members of the case its author
 * shared it with read it (#568); nobody changes it. Deleted with the membership, by its author or
 * by erasure.
 */
export const familyReport = cases.table(
  'family_report',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id').notNull(),
    caseId: uuid('case_id').notNull(),
    writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
    style: text('style').notNull(),
    document: jsonb('document').notNull(),
    fingerprints: jsonb('fingerprints').notNull(),
    /** When the brief the report read was last saved; null when there was none. */
    briefUpdatedAt: timestamp('brief_updated_at', { withTimezone: true }),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    cacheReadTokens: integer('cache_read_tokens'),
    cacheWriteTokens: integer('cache_write_tokens'),
    dropped: integer('dropped').notNull(),
  },
  (table) => [
    // A member who leaves takes their reports with them.
    foreignKey({
      name: 'family_report_member_fkey',
      columns: [table.caseId, table.accountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('family_report_account_written_idx').on(table.accountId, table.writtenAt),
    // What a report grant names, so a grant holds the report's own case and author.
    unique('family_report_id_case_id_account_id_key').on(table.id, table.caseId, table.accountId),
    check('family_report_style', inList(table.style, reportStyles)),
    jsonShape('family_report_document_shape', table.document, 'object', 524288),
    jsonShape('family_report_fingerprints_shape', table.fingerprints, 'array', 65536),
    check('family_report_model_format', sql`${table.model} ~ '^[a-z0-9][a-z0-9.-]{0,63}$'`),
    check(
      'family_report_prompt_version_format',
      sql`${table.promptVersion} ~ '^[a-z0-9][a-z0-9.-]{0,63}$'`,
    ),
    check(
      'family_report_counts',
      sql`${table.dropped} >= 0 AND coalesce(${table.inputTokens}, 0) >= 0 AND coalesce(${table.outputTokens}, 0) >= 0 AND coalesce(${table.cacheReadTokens}, 0) >= 0 AND coalesce(${table.cacheWriteTokens}, 0) >= 0`,
    ),
    pgPolicy('family_report_select_own', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    // A member the author shared it with, while still in the case (#568).
    pgPolicy('family_report_select_granted', {
      for: 'select',
      to: 'app_api',
      using: sql`${isMember(table.caseId)} AND ${grantedReport(table.id)}`,
    }),
    pgPolicy('family_report_insert_own', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.accountId)} AND ${isMember(table.caseId)}`,
    }),
    pgPolicy('family_report_delete_own', {
      for: 'delete',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    ...erasedByJobs('family_report', table.accountId),
    // Only for rule_concern_authors, which names an author, never a report, to the deciding admin.
    ...byDefiner('family_report', ['select']),
  ],
);

/**
 * A member of the case a family report's author let read it (#568, glossary "Shared analysis").
 * The row names the report's case and author, so its policies never read the report itself: only
 * the author gives or takes it away, to a member of the same case other than themselves, and the
 * author and the member read it. It goes with the report, and with the member's membership.
 */
export const reportGrant = cases.table(
  'report_grant',
  {
    reportId: uuid('report_id').notNull(),
    caseId: uuid('case_id').notNull(),
    authorAccountId: uuid('author_account_id').notNull(),
    accountId: uuid('account_id').notNull(),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'report_grant_pkey', columns: [table.reportId, table.accountId] }),
    foreignKey({
      name: 'report_grant_report_fkey',
      columns: [table.reportId, table.caseId, table.authorAccountId],
      foreignColumns: [familyReport.id, familyReport.caseId, familyReport.accountId],
    }).onDelete('cascade'),
    // A member who leaves loses every report shared with them at once.
    foreignKey({
      name: 'report_grant_member_fkey',
      columns: [table.caseId, table.accountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('report_grant_account_id_idx').on(table.accountId),
    check('report_grant_not_author', sql`${table.accountId} <> ${table.authorAccountId}`),
    pgPolicy('report_grant_select_author_or_reader', {
      for: 'select',
      to: 'app_api',
      using: sql`${isIdentity(table.authorAccountId)} OR ${isIdentity(table.accountId)}`,
    }),
    pgPolicy('report_grant_insert_author', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.authorAccountId)} AND ${isMember(table.caseId)}`,
    }),
    pgPolicy('report_grant_delete_author', {
      for: 'delete',
      to: 'app_api',
      using: isIdentity(table.authorAccountId),
    }),
    // A row belongs to both accounts it names, so erasing either takes it.
    ...erasedByJobs('report_grant_author', table.authorAccountId),
    ...erasedByJobs('report_grant_reader', table.accountId),
  ],
);

/**
 * A member's request for a family report (ticket #564): the style and language asked for, and,
 * once the workflow ends it, the report written or a fixed failure code. Only its author reads,
 * asks or ends it; `app_jobs` reads which account a request belongs to, and nothing else, so the
 * workflow can read the case under that account's identity.
 */
export const reportRequest = cases.table(
  'report_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id').notNull(),
    caseId: uuid('case_id').notNull(),
    style: text('style').notNull(),
    locale: text('locale').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    failure: text('failure'),
    reportId: uuid('report_id').references((): AnyPgColumn => familyReport.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    foreignKey({
      name: 'report_request_member_fkey',
      columns: [table.caseId, table.accountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('report_request_account_requested_idx').on(table.accountId, table.requestedAt),
    index('report_request_report_id_idx').on(table.reportId),
    check('report_request_style', inList(table.style, reportStyles)),
    check('report_request_locale_format', sql`${table.locale} ~ '^[a-z]{2}(-[A-Z]{2})?$'`),
    check(
      'report_request_failure_format',
      sql`${table.failure} IS NULL OR ${table.failure} ~ '^[a-z_]{1,40}$'`,
    ),
    // A failure or a report only on a request that ended, never both.
    check(
      'report_request_end',
      sql`(${table.endedAt} IS NOT NULL OR (${table.failure} IS NULL AND ${table.reportId} IS NULL)) AND (${table.failure} IS NULL OR ${table.reportId} IS NULL)`,
    ),
    pgPolicy('report_request_select_own', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    pgPolicy('report_request_insert_own', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.accountId)} AND ${isMember(table.caseId)}`,
    }),
    pgPolicy('report_request_update_own', {
      for: 'update',
      to: 'app_api',
      using: isIdentity(table.accountId),
      withCheck: isIdentity(table.accountId),
    }),
    // The workflow learns whose request it runs; its column grant shows nothing else.
    pgPolicy('report_request_lookup_by_jobs', {
      for: 'select',
      to: 'app_jobs',
      using: sql`true`,
    }),
    ...erasedByJobs('report_request', table.accountId),
  ],
);

/**
 * What a family report did about each flagged route (#583): filed a member's update request,
 * linked one already waiting or running, found an update running with no member's request, found
 * a newer active version, or was refused. Only the report's author reads it; deleting the report
 * deletes it, never the request.
 */
export const reportRuleRequestOutcomes = [
  'filed',
  'linked',
  'running',
  'current',
  'refused',
] as const;

export const reportRuleRequest = cases.table(
  'report_rule_request',
  {
    reportId: uuid('report_id')
      .notNull()
      .references((): AnyPgColumn => familyReport.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull(),
    routeId: text('route_id').notNull(),
    outcome: text('outcome').notNull(),
    /** The member's update request in `knowledge`, an identifier only; null when none was filed or linked. */
    requestId: uuid('request_id'),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.reportId, table.routeId] }),
    index('report_rule_request_account_idx').on(table.accountId),
    check(
      'report_rule_request_route_id_format',
      sql`${table.routeId} ~ '^[a-z]{2}-[a-z0-9][a-z0-9-]{0,62}$'`,
    ),
    check('report_rule_request_outcome', inList(table.outcome, reportRuleRequestOutcomes)),
    check(
      'report_rule_request_request',
      sql`(${table.outcome} IN ('filed', 'linked')) = (${table.requestId} IS NOT NULL)`,
    ),
    pgPolicy('report_rule_request_select_own', {
      for: 'select',
      to: 'app_api',
      using: isIdentity(table.accountId),
    }),
    pgPolicy('report_rule_request_insert_own', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.accountId)} AND EXISTS (SELECT 1 FROM ${familyReport} WHERE ${familyReport.id} = ${table.reportId} AND ${isIdentity(familyReport.accountId)})`,
    }),
    ...erasedByJobs('report_rule_request', table.accountId),
  ],
);

/**
 * One move of the family plan (ADR-0040): in a stage, a member of the case applies for a route as
 * principal. Every member of the case reads and writes the plan, which holds no facts about
 * anyone; a write replaces the whole plan. Deleting the principal deletes the move.
 */
export const planMove = cases.table(
  'plan_move',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id').notNull(),
    /** The move's place in the plan as the family last wrote it. */
    position: integer('position').notNull(),
    stage: integer('stage').notNull(),
    routeId: text('route_id').notNull(),
    principalId: uuid('principal_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    personRow([table.principalId, table.caseId], 'plan_move_principal_fkey'),
    unique('plan_move_id_case_id_key').on(table.id, table.caseId),
    unique('plan_move_case_id_position_key').on(table.caseId, table.position),
    unique('plan_move_case_id_route_id_principal_id_key').on(
      table.caseId,
      table.routeId,
      table.principalId,
    ),
    index('plan_move_principal_id_idx').on(table.principalId),
    check('plan_move_position_range', sql`${table.position} BETWEEN 0 AND 19`),
    check('plan_move_stage_range', sql`${table.stage} BETWEEN 1 AND 6`),
    check('plan_move_route_id_shape', sql`${table.routeId} ~ '^[a-z]{2}-[a-z0-9][a-z0-9-]{0,62}$'`),
    ...memberAccess('plan_move', table.caseId),
  ],
);

/** Someone a move of the family plan takes along; deleting the move or the person deletes it. */
export const planMoveDependent = cases.table(
  'plan_move_dependent',
  {
    moveId: uuid('move_id').notNull(),
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'plan_move_dependent_pkey', columns: [table.moveId, table.personId] }),
    foreignKey({
      name: 'plan_move_dependent_move_fkey',
      columns: [table.moveId, table.caseId],
      foreignColumns: [planMove.id, planMove.caseId],
    }).onDelete('cascade'),
    personRow([table.personId, table.caseId], 'plan_move_dependent_person_fkey'),
    index('plan_move_dependent_person_id_idx').on(table.personId),
    ...memberAccess('plan_move_dependent', table.caseId),
  ],
);

/** The plan's access: every member of the case reads, adds and deletes its rows; nobody updates. */
function memberAccess(table: string, caseId: AnyPgColumn) {
  return [
    pgPolicy(`${table}_select_member`, { for: 'select', to: 'app_api', using: isMember(caseId) }),
    pgPolicy(`${table}_insert_member`, {
      for: 'insert',
      to: 'app_api',
      withCheck: isMember(caseId),
    }),
    pgPolicy(`${table}_delete_member`, { for: 'delete', to: 'app_api', using: isMember(caseId) }),
  ];
}

export const checklistMarkStates = ['had', 'missing'] as const;

/** No linked document, or one the identity owns. */
const ownLink = (ownerId: unknown): SQL => sql`(${ownerId} IS NULL OR ${isIdentity(ownerId)})`;

/**
 * A keeper's mark on one document item of a route for one person (spec #519): had or missing,
 * with an optional vault document of the keeper's own. Keyed on the item's ID, so it survives a
 * route version that keeps the item. The keeper reads and writes it; a member the keeper shared
 * the person's checklist with reads it. Deleting the person deletes the mark; deleting the linked
 * document only clears the link.
 */
export const checklistMark = cases.table(
  'checklist_mark',
  {
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    routeId: text('route_id').notNull(),
    documentId: text('document_id').notNull(),
    state: text('state').notNull(),
    vaultDocumentId: uuid('vault_document_id'),
    /** The linked document's owner, who alone sees which document it is. */
    vaultOwnerId: uuid('vault_owner_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      name: 'checklist_mark_pkey',
      columns: [table.personId, table.routeId, table.documentId],
    }),
    personRow([table.personId, table.caseId], 'checklist_mark_person_fkey'),
    foreignKey({
      name: 'checklist_mark_vault_document_fkey',
      columns: [table.vaultDocumentId, table.vaultOwnerId],
      foreignColumns: [vaultDocument.id, vaultDocument.ownerId],
    }).onDelete('set null'),
    index('checklist_mark_vault_document_id_idx').on(table.vaultDocumentId),
    index('checklist_mark_case_route_idx').on(table.caseId, table.routeId),
    check('checklist_mark_state', inList(table.state, checklistMarkStates)),
    check(
      'checklist_mark_route_id_format',
      sql`${table.routeId} ~ '^[a-z]{2}-[a-z0-9][a-z0-9-]{0,62}$'`,
    ),
    check(
      'checklist_mark_document_id_format',
      sql`${table.documentId} ~ '^[a-z0-9][a-z0-9-]{0,63}$'`,
    ),
    check(
      'checklist_mark_link',
      sql`(${table.vaultDocumentId} IS NULL) = (${table.vaultOwnerId} IS NULL) AND (${table.vaultDocumentId} IS NULL OR ${table.state} = 'had')`,
    ),
    pgPolicy('checklist_mark_select_keeper_or_shared', {
      for: 'select',
      to: 'app_api',
      using: sql`${keeps(table.personId)} OR ${sharedWith(table.personId, 'checklist')}`,
    }),
    // The keeper links only their own vault document; a link a former keeper made is only cleared.
    pgPolicy('checklist_mark_insert_keeper', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${keeps(table.personId)} AND ${ownLink(table.vaultOwnerId)}`,
    }),
    pgPolicy('checklist_mark_update_keeper', {
      for: 'update',
      to: 'app_api',
      using: keeps(table.personId),
      withCheck: sql`${keeps(table.personId)} AND ${ownLink(table.vaultOwnerId)}`,
    }),
    ...keeperWrites('checklist_mark', table.personId, ['delete']),
  ],
);

export const answerProposalStatuses = ['open', 'accepted', 'declined', 'superseded'] as const;

/**
 * A member's answer to one guided question for a person they do not keep (ADR-0045): an answer
 * proposal, one per person, question and author, as the questionnaire sends it. While open, it
 * is the question's initial answer until the keeper answers, then a suggestion. Its author and the
 * person's keeper read it; only its author makes, replaces (deletes and makes again) or withdraws
 * an open one, and only the keeper closes it; a closed one stays as its history. Deleted with the person, with the author's membership, or by erasure.
 */
export const answerProposal = cases.table(
  'answer_proposal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    questionId: text('question_id').notNull(),
    authorAccountId: uuid('author_account_id').notNull(),
    answer: jsonb('answer').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: createdAt(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    // One open proposal per person, question and author; closed ones stay as their history.
    uniqueIndex('answer_proposal_open_key')
      .on(table.personId, table.questionId, table.authorAccountId)
      .where(sql`${table.status} = 'open'`),
    personRow([table.personId, table.caseId], 'answer_proposal_person_fkey'),
    // A member who leaves takes their proposals with them.
    foreignKey({
      name: 'answer_proposal_author_fkey',
      columns: [table.caseId, table.authorAccountId],
      foreignColumns: [member.caseId, member.accountId],
    }).onDelete('cascade'),
    index('answer_proposal_author_account_id_idx').on(table.authorAccountId),
    check('answer_proposal_status', inList(table.status, answerProposalStatuses)),
    check(
      'answer_proposal_decided_at',
      sql`(${table.status} = 'open') = (${table.decidedAt} IS NULL)`,
    ),
    check('answer_proposal_question_id_format', sql`${table.questionId} ~ '^[a-zA-Z]{1,64}$'`),
    jsonShape('answer_proposal_answer_shape', table.answer, 'object', 32768),
    check(
      'answer_proposal_answer_question',
      sql`${table.answer} ->> 'questionId' = ${table.questionId} AND ${table.answer} ? 'answer'`,
    ),
    pgPolicy('answer_proposal_select_author_or_keeper', {
      for: 'select',
      to: 'app_api',
      using: sql`${isIdentity(table.authorAccountId)} OR ${keeps(table.personId)}`,
    }),
    // The author answers in their own case, for a person they do not keep.
    pgPolicy('answer_proposal_insert_author', {
      for: 'insert',
      to: 'app_api',
      withCheck: sql`${isIdentity(table.authorAccountId)} AND ${isMember(table.caseId)} AND NOT ${keeps(table.personId)} AND ${table.status} = 'open'`,
    }),
    // The keeper closes an open proposal on their person; nobody changes its answer.
    pgPolicy('answer_proposal_update_keeper', {
      for: 'update',
      to: 'app_api',
      using: sql`${keeps(table.personId)} AND ${table.status} = 'open'`,
      withCheck: sql`${keeps(table.personId)} AND ${table.status} <> 'open'`,
    }),
    // The author withdraws an open proposal, or replaces it by deleting it and making a new one.
    pgPolicy('answer_proposal_delete_author', {
      for: 'delete',
      to: 'app_api',
      using: sql`${isIdentity(table.authorAccountId)} AND ${table.status} = 'open'`,
    }),
    ...erasedByJobs('answer_proposal', table.authorAccountId),
  ],
);

/** Whether the person is the identity's own: theirs by account, not merely kept by it. */
const isOwnPerson = (personId: unknown): SQL =>
  sql`EXISTS (SELECT 1 FROM ${person} WHERE ${person.id} = ${personId} AND ${isIdentity(person.accountId)})`;

/**
 * Which Feudo position or income category a saved line of the person's finances came from, and what
 * was saved then (ADR-0048). The reference is Feudo's opaque account ID or category, never an
 * institution or account name. Only the person's own account reads or writes it; an asset's link
 * goes with the owner row it names.
 */
export const feudoLink = cases.table(
  'feudo_link',
  {
    caseId: uuid('case_id').notNull(),
    personId: uuid('person_id').notNull(),
    line: text('line').notNull(),
    reference: text('reference').notNull(),
    /** The asset a position was saved on; null for an income, which has no row of its own. */
    assetId: uuid('asset_id'),
    imported: jsonb('imported').notNull(),
    /** The person saved another income amount than the file's. */
    adjusted: boolean('adjusted').notNull().default(false),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'feudo_link_pkey', columns: [table.personId, table.line, table.reference] }),
    personRow([table.personId, table.caseId], 'feudo_link_person_fkey'),
    foreignKey({
      name: 'feudo_link_owner_fkey',
      columns: [table.assetId, table.personId],
      foreignColumns: [assetOwner.assetId, assetOwner.personId],
    }).onDelete('cascade'),
    unique('feudo_link_asset_key').on(table.assetId, table.personId),
    check('feudo_link_line', sql`${table.line} IN ('position', 'income')`),
    check(
      'feudo_link_position_asset',
      sql`(${table.line} = 'position') = (${table.assetId} IS NOT NULL)`,
    ),
    check('feudo_link_reference_length', sql`char_length(${table.reference}) BETWEEN 1 AND 200`),
    jsonShape('feudo_link_imported_shape', table.imported, 'object', 512),
    pgPolicy('feudo_link_select_own', {
      for: 'select',
      to: 'app_api',
      using: isOwnPerson(table.personId),
    }),
    ...(['insert', 'update', 'delete'] as const).map((command) =>
      pgPolicy(`feudo_link_${command}_own`, {
        for: command,
        to: 'app_api',
        ...(command === 'insert' ? {} : { using: isOwnPerson(table.personId) }),
        ...(command === 'delete' ? {} : { withCheck: isOwnPerson(table.personId) }),
      }),
    ),
  ],
);
