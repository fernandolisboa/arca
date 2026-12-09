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
 * "Escrever de novo" (#584): asks for a new report in an out-of-date report's style through the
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
  const { t } = words;
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: () =>
      reach(api.call(routes.startFamilyReport, { style, locale: reportLocale(words.language) })),
    onSuccess: ({ requestId }) => {
      void queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey });
      onStarted(requestId);
    },
  });
  const refusal = start.error === null ? undefined : startRefusal(start.error);
  return (
    <div className="flex flex-col items-start gap-2 print:hidden">
      <Button
        variant="secondary"
        disabled={start.isPending}
        onClick={() => {
          start.mutate();
        }}
      >
        {t('reports.rewrite')}
      </Button>
      {refusal !== undefined && (
        <p role="alert" className="text-small text-danger-ink">
          {t(`reports.refusal.${refusal}`)}
        </p>
      )}
    </div>
  );
}
