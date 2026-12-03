import { reportSteps, stepTelemetry } from './step-context.js';
import { withStepError } from './step-error.js';
import type { EntityId } from './workflow-arguments.js';

/**
 * Writes the requested report, or ends the request with a failure. Never retried, so no model call
 * is paid for twice; a request a crash left with no end shows as stalled after 15 minutes.
 */
export async function runReportStep(requestId: EntityId): Promise<void> {
  'use step';
  await withStepError('report_failed', stepTelemetry, async () =>
    (await reportSteps()).write(requestId),
  );
}
runReportStep.maxRetries = 0;
