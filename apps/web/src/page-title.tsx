import type { MessageKey } from '@arca/i18n';
import { useMatches } from '@tanstack/react-router';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

declare module '@tanstack/react-router' {
  /** Required, so the typecheck fails on a route that does not name itself. */
  interface StaticDataRouteOption {
    /** Its name in the browser tab: a fixed message, never a person's data. */
    readonly title: MessageKey;
    /** It works from a link's one-time token, not the session, so it outlives an account's end. */
    readonly fromLink?: true;
  }
}

const StandInContext = createContext<(title: MessageKey | undefined) => void>(() => undefined);

/** Names the browser tab after the route on screen, such as "Rotas · Arca". */
export function PageTitle({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const [standIn, setStandIn] = useState<MessageKey>();
  const route = useMatches({ select: (matches) => matches.at(-1)?.staticData.title });
  const page = standIn ?? route;
  const title = page === undefined ? t('app.name') : t('pageTitle.format', { page: t(page) });
  useEffect(() => {
    document.title = title;
  }, [title]);
  return <StandInContext value={setStandIn}>{children}</StandInContext>;
}

/** The tab's name while a screen stands in for the route's own, such as an error. */
export function useStandInTitle(title: MessageKey): void {
  const setStandIn = use(StandInContext);
  useEffect(() => {
    setStandIn(title);
    return () => {
      setStandIn(undefined);
    };
  }, [setStandIn, title]);
}
