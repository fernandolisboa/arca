import type { ReportDocument } from '@arca/domain';

export const iso = (at: Date | string) => new Date(at).toISOString();

/** A report's title in every list: its recommended strategy's. */
export const recommendedTitle = (document: ReportDocument) =>
  document.strategies.find((strategy) => strategy.recommended)?.title ?? '';
