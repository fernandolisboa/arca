import { startWorkflow } from './start-workflow.js';
import { entityId } from './workflow-arguments.js';
import { writeReport } from './write-report.js';

/** Starts writing a stored report request, with its identifier only (#564). */
export const startReport = async (requestId: string): Promise<void> => {
  await startWorkflow(writeReport, [entityId(requestId)]);
};
