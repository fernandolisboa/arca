import type { DestinationComparison } from '@arca/api-contract/client';
import { Bar } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { comparisonQuery } from '../api.js';
import { FlagLead } from '../country-flag.js';
import { useKnowledgeWords } from '../knowledge/words.js';
import { blockStaleMs, CaseData } from './block-data.js';
import { topRanked } from './blocks.js';

/** The first countries of the case's comparison; outside a case, what comparing does. */
export function TopDestinations({
  inCase,
  count,
  art,
}: {
  readonly inCase: boolean | undefined;
  readonly count: number;
  /** Drawn while fewer than three countries have a total, so a tall card is not left empty. */
  readonly art?: ReactNode;
}) {
  const { t } = useTranslation();
  const comparison = useQuery({
    ...comparisonQuery,
    enabled: inCase === true,
    staleTime: blockStaleMs,
  });
  return (
    <CaseData inCase={inCase} query={comparison} outside={t('home.destinations.body')}>
      {(data) => <Ranking comparison={data} count={count} art={art} />}
    </CaseData>
  );
}

function Ranking({
  comparison,
  count,
  art,
}: {
  readonly comparison: DestinationComparison;
  readonly count: number;
  readonly art: ReactNode;
}) {
  const words = useKnowledgeWords();
  const { t } = words;
  const top = topRanked(comparison, count);
  if (top.length === 0) {
    return (
      <>
        <p className="text-muted">{t('home.dashboard.noRanking')}</p>
        {art}
      </>
    );
  }
  return (
    <>
      <ol className="flex flex-col gap-3">
        {top.map((country, index) => {
          const total = words.decimal(country.total);
          return (
            <li key={country.country} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-medium">
                  <FlagLead code={country.country} />
                  {words.country(country.country)}
                </span>
                <span className="font-display text-lead tabular-nums">
                  <span aria-hidden="true">{total}</span>
                  <span className="sr-only">{t('compare.totalLabel', { total })}</span>
                </span>
              </span>
              <Bar ratio={Number(country.total) / 10} lead={country.rank === 1} row={index} />
            </li>
          );
        })}
      </ol>
      {top.length < 3 && art}
    </>
  );
}
