import type { DepartureChecklist } from '@arca/api-contract/client';
import { Button, SectionIndex } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { departureChecklistsQuery } from '../api.js';
import { FlagLead } from '../country-flag.js';
import { useKnowledgeWords } from '../knowledge/words.js';
import { Page, PageColumns, PageLoading } from '../page.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';
import { SourcedSection } from '../sourced-section.js';

export const Route = createFileRoute('/departure')({
  component: Departure,
  staticData: { title: 'shell.pages.departure' },
});

/**
 * Saída do país (ADR-0038): what to do when leaving a country, and the documents that trace where
 * the money came from, each item with the official pages it rests on.
 */
function Departure() {
  const { t } = useTranslation();
  const session = useSession();
  const checklists = useQuery({ ...departureChecklistsQuery, enabled: session.data !== undefined });
  const title = t('departure.title');
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('departure.signIn')} />;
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
    return <PageLoading title={title} lead={t('departure.lead')} side="start" />;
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

const sectionId = (country: string, section: string) => `departure-${country}-${section}`;

/** Every section of every checklist; the country goes in front only when there is more than one. */
function DepartureIndex({ checklists }: { readonly checklists: readonly DepartureChecklist[] }) {
  const words = useKnowledgeWords();
  const { t } = words;
  const entries = checklists.flatMap((checklist) =>
    checklist.sections.map((section) => {
      const label = t(`departure.section.${section.id}` as never);
      return {
        id: sectionId(checklist.country, section.id),
        label:
          checklists.length > 1
            ? t('departure.indexEntry', {
                country: words.country(checklist.country),
                section: label,
              })
            : label,
        count: section.items.length,
        countLabel: t('departure.items', { count: section.items.length }),
      };
    }),
  );
  return <SectionIndex label={t('departure.index')} entries={entries} />;
}

function Checklist({ checklist }: { readonly checklist: DepartureChecklist }) {
  const words = useKnowledgeWords();
  const { t } = words;
  const headingId = `departure-${checklist.country}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <h3 id={headingId} className="font-display text-lead">
        <FlagLead code={checklist.country} />
        {words.country(checklist.country)}
      </h3>
      {checklist.sections.map((section) => (
        <SourcedSection
          key={section.id}
          id={sectionId(checklist.country, section.id)}
          heading={t(`departure.section.${section.id}` as never)}
          countLabel={t('departure.items', { count: section.items.length })}
          items={section.items.map((item) => ({
            id: item.id,
            title: t(`departure.item.${item.id}.title` as never),
            body: t(`departure.item.${item.id}.body` as never),
            sources: item.sources,
          }))}
          words={words}
        />
      ))}
    </section>
  );
}
