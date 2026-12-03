import type { ClaudeKey } from '../ai/claude.js';
import type { DeploymentEnvironment } from '../config.js';
import { type ReportModel, claudeStrategist } from './claude-strategist.js';
import { scriptedStrategist } from './scripted-strategist.js';
import type { Strategist } from './strategist.js';

/**
 * The strategist a deployment has, or none without a key source, so asking for a report answers
 * 503. Production has one since the report evaluation passed twice on one commit (real-data gate
 * item 10; ticket #566). A development server asked for the scripted one, as the e2e build is,
 * gets it and never calls Claude; any other with a key calls Claude.
 */
export function strategistFor(
  environment: DeploymentEnvironment,
  apiKey: ClaudeKey | undefined,
  model: ReportModel,
  scripted = false,
): Strategist | undefined {
  if (environment === 'development' && scripted) return scriptedStrategist;
  return apiKey === undefined ? undefined : claudeStrategist({ apiKey, model });
}
