import type { DepartureChecklist, DepartureSource } from '@arca/api-contract/client';
import { Button, cardClass, formatCalendarDate, SectionIndex, SourceChip } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { departureChecklistsQuery, sessionQuery } from '../api.js';
import { FlagLead } from '../country-flag.js';
import { textLinkClass } from '../forms/text-link.js';
import { Page, PageColumns } from '../page.js';

export const Route = createFileRoute('/departure')({ component: Departure });

/**
 * Saída do país (ADR-0038): what to do when leaving a country, and the documents that trace where
 * the money came from, each item with the official pages it rests on.
 */
function Departure() {
  const { t } = useTranslation();
  const session = useQuery(sessionQuery);
  const checklists = useQuery({ ...departureChecklistsQuery, enabled: session.isSuccess });
  const title = t('departure.title');
  if (session.isError) {
    return (
      <Page narrow title={title}>
        <p>{t('departure.signIn')}</p>
        <Link to="/sign-in" className={textLinkClass}>
          {t('session.signIn')}
        </Link>
      </Page>
    );
  }
  if (checklists.isError) {
    return (
      <Page narrow title={title}>
        <p role="alert">{t('departure.failed')}</p>
        <Button onClick={() => void checklists.refetch()}>{t('departure.retry')}</Button>
      </Page>
    );
  }
  if (!checklists.isSuccess) {
    return (
      <Page title={title}>
        <p className="text-muted">{t('departure.loading')}</p>
      </Page>
    );
  }
  const all = checklists.data.checklists;
  return (
    <Page title={title} lead={t('departure.lead')}>
      {all.length === 0 ? (
        <p className="text-muted">{t('departure.empty')}</p>
      ) : (
        <PageColumns sideAt="start" side={<DepartureIndex checklists={all} />}>
          {all.map((checklist) => (
            <Checklist key={checklist.country} checklist={checklist} />
          ))}
        </PageColumns>
      )}
    </Page>
  );
}

type Section = DepartureChecklist['sections'][number];

const sectionId = (country: string, section: string) => `departure-${country}-${section}`;

function useCountryName() {
  const { i18n } = useTranslation();
  const names = new Intl.DisplayNames([i18n.language], { type: 'region', fallback: 'code' });
  return (code: string) => names.of(code) ?? code;
}

/** Every section of every checklist; the country goes in front only when there is more than one. */
function DepartureIndex({ checklists }: { readonly checklists: readonly DepartureChecklist[] }) {
  const { t } = useTranslation();
  const countryName = useCountryName();
  const entries = checklists.flatMap((checklist) =>
    checklist.sections.map((section) => {
      const label = t(`departure.section.${section.id}` as never);
      return {
        id: sectionId(checklist.country, section.id),
        label:
          checklists.length > 1
            ? t('departure.indexEntry', { country: countryName(checklist.country), section: label })
            : label,
        count: section.items.length,
        countLabel: t('departure.items', { count: section.items.length }),
      };
    }),
  );
  return <SectionIndex label={t('departure.index')} entries={entries} />;
}

function Checklist({ checklist }: { readonly checklist: DepartureChecklist }) {
  const countryName = useCountryName();
  const headingId = `departure-${checklist.country}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <h3 id={headingId} className="font-display text-lead">
        <FlagLead code={checklist.country} />
        {countryName(checklist.country)}
      </h3>
      {checklist.sections.map((section) => (
        <ChecklistSection key={section.id} country={checklist.country} section={section} />
      ))}
    </section>
  );
}

function ChecklistSection({
  country,
  section,
}: {
  readonly country: string;
  readonly section: Section;
}) {
  const { t } = useTranslation();
  const id = sectionId(country, section.id);
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col gap-3">
      <h4
        id={`${id}-title`}
        className="flex flex-wrap items-baseline gap-x-2 font-display text-title"
      >
        {t(`departure.section.${section.id}` as never)}
        <span className="font-sans text-caption font-normal text-muted">
          {t('departure.items', { count: section.items.length })}
        </span>
      </h4>
      <ol className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {section.items.map((item) => (
          <li key={item.id} className={`${cardClass} flex flex-col gap-2 p-5`}>
            <p className="font-semibold">{t(`departure.item.${item.id}.title` as never)}</p>
            <p className="text-small text-muted">{t(`departure.item.${item.id}.body` as never)}</p>
            <Sources sources={item.sources} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * An item's official pages as chips, each naming the page's host, then the day they were read.
 * Sources read on different days are grouped by day, so no date stands for a page it does not cover.
 */
function Sources({ sources }: { readonly sources: readonly DepartureSource[] }) {
  const { t, i18n } = useTranslation();
  // Only https pages show as chips, so a day keeps its date only when one of them remains.
  const shown = sources.filter((source) => source.url.startsWith('https://'));
  const days = [...new Set(shown.map((source) => source.verifiedAt))];
  return (
    <ul aria-label={t('departure.sources')} className="mt-auto flex flex-col gap-1 pt-2">
      {days.map((day) => (
        <li key={day} className="flex flex-wrap items-center gap-2">
          {shown
            .filter((source) => source.verifiedAt === day)
            .map((source) => (
              <SourceChip key={source.url} href={source.url} title={source.title} />
            ))}
          <time dateTime={day} className="text-caption text-muted">
            {t('departure.verified', { date: formatCalendarDate(day, i18n.language) })}
          </time>
        </li>
      ))}
    </ul>
  );
}
