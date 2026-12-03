import { runReportStep } from './report-steps.js';
import type { EntityId } from './workflow-arguments.js';

/** A family report (#564): one step, given the request's identifier only. */
export async function writeReport(requestId: EntityId): Promise<void> {
  'use workflow';
  await runReportStep(requestId);
}
