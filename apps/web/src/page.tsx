import { PageHeader, type SpotName } from '@arca/ui';
import { useLocation } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { areaAt } from './navigation.js';
import { pageIntroId } from './tour/tours.js';

/**
 * A page with its header, across the shell's full width so a wide screen lays panels side by
 * side. The header names the area the route belongs to and shows its drawing (spec 0006, Page
 * header), in every state of the page. `narrow` keeps a centered column for short forms; a page
 * outside the areas, such as signing in, then gets a plain title. `spot` gives a page outside
 * the areas its drawing.
 */
export function Page({
  title,
  lead,
  narrow = false,
  spot,
  actions,
  children,
}: {
  readonly title: string;
  readonly lead?: string;
  readonly narrow?: boolean;
  readonly spot?: SpotName;
  /** Controls for the whole screen, at the top right beside the title. */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const titleId = useId();
  const area = areaAt(pathname);
  return (
    <section
      aria-labelledby={titleId}
      className={`flex flex-col gap-5 ${narrow ? 'mx-auto max-w-md' : 'w-full'}`}
    >
      {/* A screen hint returns focus to the intro when it closes, so the place is not lost. */}
      <PageHeader
        introId={pageIntroId}
        titleId={titleId}
        title={title}
        lead={lead}
        actions={actions}
        compact={narrow && area === undefined}
        areaLabel={area === undefined ? undefined : t(`shell.areas.${area.id}`)}
        spot={area?.spot ?? spot}
      />
      {children}
    </section>
  );
}

/** A short form under a full page header: kept to a readable measure, aligned with the title. */
export const formColumnClass = 'flex max-w-md flex-col gap-5';

/**
 * Where a page keeps its side column: at the `start` for an index, or a `list` that already fits
 * beside its content on a tablet; at the `end`, or wider there as a `third` of the page or for the
 * `detail` of what is picked.
 */
type SideAt = 'start' | 'list' | 'end' | 'third' | 'detail';

/** The columns of a page with a side column, shared with its loading state so nothing jumps. */
export const columnsClass: Readonly<Record<SideAt, string>> = {
  start: 'lg:grid-cols-[17rem_minmax(0,1fr)]',
  list: 'md:grid-cols-[17rem_minmax(0,1fr)]',
  end: 'lg:grid-cols-[minmax(0,1fr)_22rem]',
  third: 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]',
  detail: 'lg:grid-cols-[minmax(0,1fr)_minmax(24rem,32rem)]',
};

const loadingBlock = 'animate-stage-pulse rounded-card bg-soft';

/** Quiet blocks where the content is about to be; the words are for screen readers. */
export function LoadingBlocks({ side, above = false }: Pick<PageLoadingProps, 'side' | 'above'>) {
  const { t } = useTranslation();
  const blocks = (
    <>
      <div className={`${loadingBlock} h-40`} />
      <div className={`${loadingBlock} h-64`} />
    </>
  );
  return (
    <>
      <p role="status" className="sr-only">
        {t('session.loading')}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-5">
        {above && <div className={`${loadingBlock} h-80 max-lg:hidden`} />}
        {side === undefined ? (
          blocks
        ) : (
          <PageColumns sideAt={side} side={<div className={`${loadingBlock} h-48`} />}>
            {blocks}
          </PageColumns>
        )}
      </div>
    </>
  );
}

export interface PageLoadingProps {
  readonly title: string;
  /** Left out when the lead itself waits for the data. */
  readonly lead?: string;
  readonly side?: SideAt;
  /** On a wide screen, that page starts with a block across both columns. */
  readonly above?: boolean;
}

/**
 * A page while its data loads, already as wide and as divided as the page that replaces it, so
 * nothing jumps. `side` is where that page keeps its side column, if it has one.
 */
export function PageLoading({ title, lead, side, above = false }: PageLoadingProps) {
  return (
    <Page title={title} {...(lead === undefined ? {} : { lead })}>
      <LoadingBlocks above={above} {...(side === undefined ? {} : { side })} />
    </Page>
  );
}

/** On a wide screen, a column keeps its own scroll, so a long one never grows the page. */
export const stickyColumnClass =
  'lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto';

/**
 * A page's content beside a side column on a wide screen: the side holds the actions and forms,
 * the main column what they act on. The side comes first in reading order, so a phone shows it
 * on top. `sideAt="start"` puts the side on the left, for a section index.
 */
export function PageColumns({
  side,
  sideAt = 'end',
  children,
}: {
  readonly side: ReactNode;
  readonly sideAt?: SideAt;
  readonly children: ReactNode;
}) {
  const atStart = sideAt === 'start' || sideAt === 'list';
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:gap-8 ${columnsClass[sideAt]}`}
    >
      <div
        className={`flex min-w-0 flex-col gap-4 lg:row-start-1 ${atStart ? 'lg:col-start-1' : 'lg:col-start-2'} ${stickyColumnClass}`}
      >
        {side}
      </div>
      <div
        className={`flex min-w-0 flex-col gap-5 lg:row-start-1 ${atStart ? 'lg:col-start-2' : 'lg:col-start-1'}`}
      >
        {children}
      </div>
    </div>
  );
}
