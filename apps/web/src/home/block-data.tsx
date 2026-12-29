import { Button } from '@arca/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

// How a part of the home shows data it reads on its own: each one loads and fails by itself.

/** The parts read what their pages read; a few minutes old is fresh enough for a summary. */
export const blockStaleMs = 5 * 60_000;

/**
 * A block's own data: a quiet line while it loads, and on failure a line and a retry that touch
 * nothing else on the page.
 */
function Loaded<Data>({
  query,
  children,
}: {
  readonly query: UseQueryResult<Data>;
  readonly children: (data: Data) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.data !== undefined) return children(query.data);
  if (query.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-muted">
          {t('home.dashboard.failed')}
        </p>
        <Button
          variant="secondary"
          disabled={query.isFetching}
          aria-busy={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t('home.dashboard.retry')}
        </Button>
      </div>
    );
  }
  return <Loading />;
}

function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-muted">
      {t('home.dashboard.loading')}
    </p>
  );
}

/** A block's body: its data once in a case, the area's own words outside one, or a wait. */
export function CaseData<Data>({
  inCase,
  query,
  outside,
  children,
}: {
  readonly inCase: boolean | undefined;
  readonly query: UseQueryResult<Data>;
  readonly outside: string;
  readonly children: (data: Data) => ReactNode;
}) {
  if (inCase === undefined) return <Loading />;
  if (!inCase) return <p className="text-muted">{outside}</p>;
  return <Loaded query={query}>{children}</Loaded>;
}
