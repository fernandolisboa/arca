import type { MessageKey } from '@arca/i18n';
import { useMatches } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

declare module '@tanstack/react-router' {
  /** Required, so the typecheck fails on a route that does not name itself. */
  interface StaticDataRouteOption {
    /** Its name in the browser tab: a fixed message, never a person's data. */
    readonly title: MessageKey;
  }
}

/** Names the browser tab after the screen: "Rotas · Arca". */
export function usePageTitle(): void {
  const { t } = useTranslation();
  // With no route for the path, the root's own title is what is left: the missing page.
  const page = useMatches({
    select: (matches): MessageKey | undefined =>
      matches.some((match) => match.status === 'error')
        ? 'failure.title'
        : matches.at(-1)?.staticData.title,
  });
  const title = page === undefined ? t('app.name') : t('pageTitle.format', { page: t(page) });
  useEffect(() => {
    document.title = title;
  }, [title]);
}
