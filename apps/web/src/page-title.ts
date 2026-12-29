import { useMatches } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/** The catalog key of a screen's name in the browser tab: a fixed name, never a person's data. */
type PageTitleKey = ParseKeys;

declare module '@tanstack/react-router' {
  /** Required, so the typecheck fails on a route that does not name itself. */
  interface StaticDataRouteOption {
    readonly title: PageTitleKey;
  }
}

/** Names the browser tab after the screen: "Rotas · Arca". */
export function usePageTitle(): void {
  const { t } = useTranslation();
  // With no route for the path, the root's own title is what is left: the missing page.
  const page = useMatches({
    select: (matches): PageTitleKey | undefined =>
      matches.some((match) => match.status === 'error')
        ? 'failure.title'
        : matches.at(-1)?.staticData.title,
  });
  const title = page === undefined ? t('app.name') : t('pageTitle.format', { page: t(page) });
  useEffect(() => {
    document.title = title;
  }, [title]);
}
