import { type AiEffort } from '@arca/api-contract/routes';
import { reportReplySchema } from '@arca/domain';
import type { JSONSchema7 } from 'ai';
import { z } from 'zod';
import { ClaudeCallError, type ClaudeSettings, claudeClient } from '../ai/claude.js';
import { reportContext, reportInstructions, reportMessage, reportPromptVersion } from './prompt.js';
import { type Strategist, StrategistError } from './strategist.js';

/** The model and effort a report runs on: Configurações › IA's `report` stage, read per call. */
export type ReportModel = () => Promise<{
  readonly model: string;
  readonly effort: AiEffort | null;
}>;

export interface ClaudeStrategistSettings extends ClaudeSettings {
  readonly model: ReportModel;
  readonly timeoutMs?: number;
}

const replyJsonSchema = z.toJSONSchema(reportReplySchema, { io: 'input' }) as JSONSchema7;

/**
 * The Claude adapter of the `Strategist` port (ticket #564): one structured-output call against
 * the reply schema, no tools, telemetry off, a timeout under the function's limit and a token cap.
 * The request is laid out stable-first: the instructions, then the public catalog digest, each
 * closed by a one-hour cache breakpoint; the family digest, the masked brief and the question
 * follow, never marked. The SDK retries nothing; the workflow asks again once.
 */
export function claudeStrategist({
  model,
  timeoutMs = 270_000,
  ...settings
}: ClaudeStrategistSettings): Strategist {
  const claude = claudeClient(settings);
  return {
    async write(request, limits) {
      try {
        const chosen = await model();
        const { output, ...usage } = await claude.object({
          model: chosen.model,
          instructions: reportInstructions,
          context: reportContext(request),
          prompt: reportMessage(request),
          schema: replyJsonSchema,
          schemaName: 'family_report',
          maxOutputTokens: 32_000,
          timeoutMs: Math.min(timeoutMs, limits.timeoutMs),
          ...(chosen.effort === null ? {} : { anthropic: { effort: chosen.effort } }),
        });
        return { reply: output, model: chosen.model, promptVersion: reportPromptVersion, ...usage };
      } catch (error) {
        if (error instanceof ClaudeCallError) throw new StrategistError(error.kind, error.detail);
        throw new StrategistError('failed');
      }
    },
  };
}
