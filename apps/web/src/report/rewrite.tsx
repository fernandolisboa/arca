import { type ReportStyle, reportLocales, routes } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, familyReportsQuery } from '../api.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { reach } from '../requests.js';
import { startRefusal } from './shape.js';

/** The report's language: the screen's, when reports are written in it. */
export function reportLocale(language: string): (typeof reportLocales)[number] {
  return reportLocales.find((locale) => locale === language) ?? reportLocales[0];
}

/**
 * Asks for a new report in a style, in the screen's language, through the start endpoint, so every
 * way of asking meets the same caps and says the same refusals.
 */
export function useStartReport(words: KnowledgeWords, onStarted: (requestId: string) => void) {
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: (style: ReportStyle) =>
      reach(api.call(routes.startFamilyReport, { style, locale: reportLocale(words.language) })),
    onSuccess: ({ requestId }) => {
      void queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey });
      onStarted(requestId);
    },
  });
  return {
    start: (style: ReportStyle) => {
      start.mutate(style);
    },
    pending: start.isPending,
    refusal: start.error === null ? undefined : startRefusal(start.error),
  };
}

/** Why asking for a report was refused, worded for the member. */
export function StartRefusalAlert({
  refusal,
  words,
}: {
  readonly refusal: ReturnType<typeof useStartReport>['refusal'];
  readonly words: KnowledgeWords;
}) {
  return refusal === undefined ? null : (
    <p role="alert" className="text-small text-danger-ink">
      {words.t(`reports.refusal.${refusal}`)}
    </p>
  );
}

/**
 * "Escrever de novo": asks for a new report in an out-of-date report's style through the
 * same start as a new one, so its caps and their messages apply unchanged.
 */
export function RewriteReport({
  style,
  words,
  onStarted,
}: {
  readonly style: ReportStyle;
  readonly words: KnowledgeWords;
  readonly onStarted: (requestId: string) => void;
}) {
  const { start, pending, refusal } = useStartReport(words, onStarted);
  return (
    <div className="flex flex-col items-start gap-2 print:hidden">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => {
          start(style);
        }}
      >
        {words.t('reports.rewrite')}
      </Button>
      <StartRefusalAlert refusal={refusal} words={words} />
    </div>
  );
}
