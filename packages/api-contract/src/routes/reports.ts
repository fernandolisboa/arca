import {
  type ReportDocument,
  type ReportStyle,
  maxReportsPerAuthor,
  maxRuleConcerns,
  memberRequestStates,
  reportDocumentSchema,
  routeIdSchema,
  reportStyleSchema,
  reportStyles,
} from '@arca/domain';
import { z } from 'zod';
import type { RouteDefinition } from './index.js';

/*
 * The family report (spec #560, ticket #564): a member asks for one, a workflow writes it, and it
 * is kept, frozen, for its author alone. Like the rest of the case, every route needs a session and
 * a confirmed account (401, 403) and answers 404 not_found outside a case.
 */

/** The languages a report is written in: the app's locales. */
export const reportLocales = ['pt-BR'] as const;

export const StartFamilyReportRequest = z.strictObject({
  style: reportStyleSchema,
  locale: z.enum(reportLocales),
});
export type StartFamilyReportRequest = z.infer<typeof StartFamilyReportRequest>;

export const StartedFamilyReport = z.object({ requestId: z.uuid() });
export type StartedFamilyReport = z.infer<typeof StartedFamilyReport>;

/** Why a request ended without a report: the reply's check, the model call or the cap. */
export const reportFailures = [
  'unparsable',
  'emptied_strategy',
  'recommended_dropped',
  'no_strategy',
  'timeout',
  'unavailable',
  'failed',
  'not_found',
  'report_cap',
  'not_started',
] as const;
export type ReportFailure = (typeof reportFailures)[number];

export const FamilyReportRequestState = z.object({
  requestId: z.uuid(),
  requestedAt: z.iso.datetime({ offset: true }),
  /** `stalled`: no end 15 minutes after it was asked for, so it no longer blocks a new one. */
  state: z.enum(['running', 'stalled', 'finished', 'failed']),
  failure: z.enum(reportFailures).nullable(),
  /** The report written, once finished, unless its author deleted it since. */
  reportId: z.uuid().nullable(),
});
export type FamilyReportRequestState = z.infer<typeof FamilyReportRequestState>;

export const FamilyReportRequestQuery = z.strictObject({ requestId: z.uuid() });
export const FamilyReportQuery = z.strictObject({ reportId: z.uuid() });

/** What the author's list shows of one report. */
export const FamilyReportListed = z.object({
  reportId: z.uuid(),
  writtenAt: z.iso.datetime({ offset: true }),
  /** The recommended strategy's title. */
  title: z.string(),
  style: reportStyleSchema,
  /**
   * A move's version or status changed since, the brief did, or a flagged rule was updated: the
   * report is never recomputed.
   */
  outOfDate: z.boolean(),
  /** A route the report flagged has an active version newer than the one it used (#584). */
  ruleUpdated: z.boolean(),
});
export type FamilyReportListed = z.infer<typeof FamilyReportListed>;

export const FamilyReports = z.object({
  reports: z.array(FamilyReportListed).max(maxReportsPerAuthor),
  /** The most reports an author keeps; at the cap a new one waits for a deletion. */
  cap: z.int().min(1),
  /** The request still being written, if any, so the screen can follow it. */
  live: FamilyReportRequestState.nullable(),
});
export type FamilyReports = z.infer<typeof FamilyReports>;

/**
 * What the report did about one flagged route's update (#583): filed a member's request, linked
 * one already waiting or running, found an update running that no member asked for, found the
 * rule already updated, or was refused. `state` is the filed or linked request's, read today.
 */
export const FlaggedRouteUpdate = z.strictObject({
  routeId: routeIdSchema,
  outcome: z.enum(['filed', 'linked', 'running', 'current', 'refused']),
  /** `updated` once the route has an active version newer than the report's, whatever the request's. */
  state: z.enum([...memberRequestStates, 'updated']).nullable(),
});
export type FlaggedRouteUpdate = z.infer<typeof FlaggedRouteUpdate>;

export const FamilyReport = FamilyReportListed.omit({ title: true }).extend({
  /** The report as it was written, never recomputed. */
  document: reportDocumentSchema,
  /** The update of each route the report flagged, shown to its author only. */
  ruleUpdates: z.array(FlaggedRouteUpdate).max(maxRuleConcerns),
});
export type FamilyReport = z.infer<typeof FamilyReport>;
export type { ReportDocument, ReportStyle };
export { reportStyles };

export const DeleteFamilyReportRequest = z.strictObject({ reportId: z.uuid() });

export const startFamilyReport = {
  method: 'post',
  path: '/case/reports',
  operationId: 'startFamilyReport',
  summary:
    "Asks for a family report in a style and language and starts writing it from what the caller sees and the caller's own brief; 5 per day per account (429 rate_limited); 409 report_live while another is being written, report_cap at the cap; 503 report_unavailable where no report writer is configured",
  body: StartFamilyReportRequest,
  response: { description: 'The request', schema: StartedFamilyReport },
} as const satisfies RouteDefinition<typeof StartedFamilyReport>;

export const getFamilyReportRequest = {
  method: 'get',
  path: '/case/reports/request',
  operationId: 'getFamilyReportRequest',
  summary:
    "One of the caller's report requests: running, stalled, finished with its report or failed with a fixed code; 404 not_found for any other",
  query: FamilyReportRequestQuery,
  response: { description: 'The request', schema: FamilyReportRequestState },
} as const satisfies RouteDefinition<typeof FamilyReportRequestState>;

export const listFamilyReports = {
  method: 'get',
  path: '/case/reports',
  operationId: 'listFamilyReports',
  summary:
    "The caller's own family reports, newest first, each with whether it is out of date, and the request being written, if any",
  response: { description: 'The reports', schema: FamilyReports },
} as const satisfies RouteDefinition<typeof FamilyReports>;

export const getFamilyReport = {
  method: 'get',
  path: '/case/report',
  operationId: 'getFamilyReport',
  summary:
    "One of the caller's own family reports as it was written, never recomputed, with whether it is out of date; 404 not_found for any other",
  query: FamilyReportQuery,
  response: { description: 'The report', schema: FamilyReport },
} as const satisfies RouteDefinition<typeof FamilyReport>;

export const deleteFamilyReport = {
  method: 'delete',
  path: '/case/report',
  operationId: 'deleteFamilyReport',
  summary:
    "Deletes one of the caller's own family reports; counts as a case write (429 rate_limited); 404 not_found for any other",
  body: DeleteFamilyReportRequest,
  response: { description: 'Deleted', schema: z.object({}) },
} as const satisfies RouteDefinition;

export const reportRoutes = {
  startFamilyReport,
  getFamilyReportRequest,
  listFamilyReports,
  getFamilyReport,
  deleteFamilyReport,
} as const;
