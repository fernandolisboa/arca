import { PageHeader } from '@arca/ui';
import { useLocation } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { areaAt } from './navigation.js';
import { pageIntroId } from './tour/tours.js';

/**
 * A page with its header, across the shell's full width so a wide screen lays panels side by
 * side. The header names the area the route belongs to and shows its drawing (spec 0006, Page
 * header). `narrow` keeps a centered column with a plain title, for short forms such as signing
 * in.
 */
export function Page({
  title,
  lead,
  narrow = false,
  actions,
  children,
}: {
  readonly title: string;
  readonly lead?: string;
  readonly narrow?: boolean;
  /** Controls for the whole screen, at the top right beside the title. */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const titleId = useId();
  const area = narrow ? undefined : areaAt(pathname);
  return (
    <section
      aria-labelledby={titleId}
      className={`flex flex-col gap-5 ${narrow ? 'mx-auto max-w-md' : 'w-full'}`}
    >
      {narrow ? (
        <NarrowIntro titleId={titleId} title={title} lead={lead} actions={actions} />
      ) : (
        // A screen hint returns focus to the intro when it closes, so the place is not lost.
        <PageHeader
          introId={pageIntroId}
          titleId={titleId}
          title={title}
          lead={lead}
          actions={actions}
          area={area === undefined ? undefined : t(`shell.areas.${area.id}`)}
          spot={area?.spot}
        />
      )}
      {children}
    </section>
  );
}

function NarrowIntro({
  titleId,
  title,
  lead,
  actions,
}: {
  readonly titleId: string;
  readonly title: string;
  readonly lead: string | undefined;
  readonly actions: ReactNode;
}) {
  const intro = (
    <div id={pageIntroId} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      <h2 id={titleId} className="font-display text-title">
        {title}
      </h2>
      {lead !== undefined && <p className="max-w-prose text-muted">{lead}</p>}
    </div>
  );
  return actions === undefined ? (
    intro
  ) : (
    <div className="flex items-start justify-between gap-3">
      {intro}
      {actions}
    </div>
  );
}

/** On a wide screen, a column keeps its own scroll, so a long one never grows the page. */
export const stickyColumnClass =
  'lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto';

/**
 * A page's content beside a side column on a wide screen: the side holds the actions and forms,
 * the main column what they act on. The side comes first in reading order, so a phone shows it
 * on top.
 */
export function PageColumns({
  side,
  children,
}: {
  readonly side: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
      <div
        className={`flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 ${stickyColumnClass}`}
      >
        {side}
      </div>
      <div className="flex min-w-0 flex-col gap-5 lg:col-start-1 lg:row-start-1">{children}</div>
    </div>
  );
}
