import { Button, EmptyState, buttonClass } from '@arca/ui';
import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useStandInTitle } from './page-title.js';

/** Shown for a client path with no route; the router's default text is English. */
export function NotFound() {
  const { t } = useTranslation();
  useStandInTitle('notFound.title');
  return (
    <EmptyState
      spot="places"
      headingLevel={2}
      title={t('notFound.title')}
      body={t('notFound.body')}
      action={
        <Link to="/" className={buttonClass()}>
          {t('notFound.home')}
        </Link>
      }
    />
  );
}

/** Shown when rendering a route fails; the error itself is never displayed. */
export function Failure({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  useStandInTitle('failure.title');
  return (
    <div role="alert">
      <EmptyState
        spot="ark"
        headingLevel={2}
        title={t('failure.title')}
        body={t('failure.body')}
        action={
          <div className="flex flex-wrap justify-center gap-3 sm:justify-start">
            <Button
              onClick={() => {
                reset();
                void router.invalidate();
              }}
            >
              {t('failure.retry')}
            </Button>
            <Link to="/" className={buttonClass('secondary')}>
              {t('notFound.home')}
            </Link>
          </div>
        }
      />
    </div>
  );
}
