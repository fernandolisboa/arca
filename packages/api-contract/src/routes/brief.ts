import { z } from 'zod';
import { intakeTextSchema, maxIntakeTextLength } from './case.js';
import type { RouteDefinition } from './index.js';

/*
 * The family brief (ADR-0043): one member's own text about the family, its wishes included, kept
 * for them alone. No other member and no admin reads it. Like the rest of the case, it needs a
 * session and a confirmed account (401, 403) and answers 404 not_found outside a case.
 */

export const FamilyBrief = z.object({
  /** The caller's brief, or null before they write one or after they delete it. */
  brief: z
    .object({
      text: z.string().max(maxIntakeTextLength),
      updatedAt: z.iso.datetime({ offset: true }),
    })
    .nullable(),
});
export type FamilyBrief = z.infer<typeof FamilyBrief>;

export const WriteFamilyBriefRequest = z.strictObject({ text: intakeTextSchema });
export type WriteFamilyBriefRequest = z.infer<typeof WriteFamilyBriefRequest>;

const briefAnswer = { description: "The caller's family brief", schema: FamilyBrief };

export const getFamilyBrief = {
  method: 'get',
  path: '/case/brief',
  operationId: 'getFamilyBrief',
  summary: "The caller's own family brief, or null; 404 not_found outside a case",
  response: briefAnswer,
} as const satisfies RouteDefinition<typeof FamilyBrief>;

export const writeFamilyBrief = {
  method: 'put',
  path: '/case/brief',
  operationId: 'writeFamilyBrief',
  summary:
    "Replaces the caller's family brief and answers it; counts as a case write (429 rate_limited); 404 not_found outside a case",
  body: WriteFamilyBriefRequest,
  response: briefAnswer,
} as const satisfies RouteDefinition<typeof FamilyBrief>;

export const deleteFamilyBrief = {
  method: 'delete',
  path: '/case/brief',
  operationId: 'deleteFamilyBrief',
  summary:
    "Deletes the caller's family brief, if any, and answers null; counts as a case write (429 rate_limited); 404 not_found outside a case",
  body: z.strictObject({}),
  response: briefAnswer,
} as const satisfies RouteDefinition<typeof FamilyBrief>;

export const briefRoutes = { getFamilyBrief, writeFamilyBrief, deleteFamilyBrief } as const;
