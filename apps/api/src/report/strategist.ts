import type { ReportRequest } from '@arca/domain';
import type { ModelReply } from '../ai/model-call.js';

/**
 * The `Strategist` port (ADR-0004, ticket #564): writes a family report's arguments from the
 * report request alone, never the case it was built from. An adapter answers the model's reply as
 * data for the API to check, or throws a `StrategistError` with a fixed code and nothing of the
 * request or the reply.
 */
export interface Strategist {
  /** `timeoutMs` is the time left in the step, which an adapter's call never outlasts. */
  write(request: ReportRequest, limits: { readonly timeoutMs: number }): Promise<StrategistReply>;
}

/** Its `reply` is untrusted: the API checks it against what the call sent. */
export type StrategistReply = ModelReply;

export const strategistFailures = ['unparsable', 'timeout', 'unavailable', 'failed'] as const;
export type StrategistFailure = (typeof strategistFailures)[number];

export class StrategistError extends Error {
  override name = 'StrategistError';
  readonly code: StrategistFailure;
  /** What failed, by class or stop reason only, for the report evaluation (#566). */
  readonly detail: string | undefined;
  constructor(code: StrategistFailure, detail?: string) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}
