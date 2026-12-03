import type { ClaudeKey } from '../ai/claude.js';
import type { DeploymentEnvironment } from '../config.js';
import { type ReportModel, claudeStrategist } from './claude-strategist.js';
import { scriptedStrategist } from './scripted-strategist.js';
import type { Strategist } from './strategist.js';

/**
 * The strategist a deployment has, or none, so asking for a report answers 503. Production has
 * none until the report evaluation passes twice on one commit and the real-data gate records it
 * (spec #560, ticket #566). A development server asked for the scripted one, as the e2e build is,
 * gets it and never calls Claude; one with a key of its own calls Claude.
 */
export function strategistFor(
  environment: DeploymentEnvironment,
  apiKey: ClaudeKey | undefined,
  model: ReportModel,
  scripted = false,
): Strategist | undefined {
  if (environment === 'production') return undefined;
  if (environment === 'development' && scripted) return scriptedStrategist;
  return apiKey === undefined ? undefined : claudeStrategist({ apiKey, model });
}
