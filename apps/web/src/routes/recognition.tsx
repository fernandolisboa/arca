import type { RecognitionTrack } from '@arca/api-contract/client';
import { Button, SectionIndex } from '@arca/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { caseQuery, recognitionTracksQuery } from '../api.js';
import { FlagLead } from '../country-flag.js';
import { useKnowledgeWords } from '../knowledge/words.js';
import { Page, PageColumns, PageLoading } from '../page.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';
import { indexEntries } from '../indexed-sections.js';
import { SourcedSection } from '../sourced-section.js';

export const Route = createFileRoute('/recognition')({
  component: Recognition,
  staticData: { title: 'shell.pages.recognition' },
});

/**
 * Revalidação profissional (ADR-0041): how a profession is recognised in each destination, step by
 * step with the official pages behind each, and whom in the family each track concerns.
 */
function Recognition() {
  const { t } = useTranslation();
  const session = useSession();
  const tracks = useQuery({ ...recognitionTracksQuery, enabled: session.data !== undefined });
  const familyCase = useQuery({ ...caseQuery, enabled: session.data?.confirmed === true });
  const title = t('recognition.title');
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('recognition.signIn')} />;
  }
  if (tracks.isError) {
    return (
      <Page narrow title={title}>
        <p role="alert">{t('recognition.failed')}</p>
        <Button onClick={() => void tracks.refetch()}>{t('recognition.retry')}</Button>
      </Page>
    );
  }
  if (!tracks.isSuccess) {
    return <PageLoading title={title} lead={t('recognition.lead')} side="start" />;
  }
  const names = new Map(
    (familyCase.data?.case?.people ?? []).map((person) => [person.id, person.displayName]),
  );
  const holdersOf = new Map(
    tracks.data.holders.map(({ trackId, personIds }) => [
      trackId,
      personIds.flatMap((id) => names.get(id) ?? []),
    ]),
  );
  return (
    <Page title={title} lead={t('recognition.lead')}>
      {tracks.data.tracks.length === 0 ? (
        <p className="text-muted">{t('recognition.empty')}</p>
      ) : (
        <PageColumns sideAt="start" side={<TrackIndex tracks={tracks.data.tracks} />}>
          {tracks.data.tracks.map((track) => (
            <Track
              key={track.id}
              track={track}
              holders={familyCase.isSuccess ? (holdersOf.get(track.id) ?? []) : undefined}
            />
          ))}
        </PageColumns>
      )}
    </Page>
  );
}

const destinationId = (track: string, country: string) => `recognition-${track}-${country}`;

/** Every destination of every track; the track goes in front only when there is more than one. */
function TrackIndex({ tracks }: { readonly tracks: readonly RecognitionTrack[] }) {
  const words = useKnowledgeWords();
  const { t } = words;
  const entries = indexEntries(
    tracks.flatMap((track) =>
      track.destinations.map(({ country, steps }) => ({
        id: destinationId(track.id, country),
        group: t(`recognition.track.${track.id}` as never),
        section: words.country(country),
        count: steps.length,
        countLabel: t('recognition.steps', { count: steps.length }),
      })),
    ),
    (track, country) => t('recognition.indexEntry', { track, country }),
  );
  return <SectionIndex label={t('recognition.index')} entries={entries} />;
}

function Track({
  track,
  holders,
}: {
  readonly track: RecognitionTrack;
  /** The names of the people it concerns, or nothing until the case has loaded. */
  readonly holders: readonly string[] | undefined;
}) {
  const words = useKnowledgeWords();
  const { t } = words;
  const headingId = `recognition-${track.id}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="font-display text-lead">
          {t(`recognition.track.${track.id}` as never)}
        </h3>
        {holders !== undefined && (
          <p className="text-small text-muted">
            {holders.length > 0
              ? t('recognition.holders', { names: words.list(holders) })
              : t('recognition.noHolders')}
          </p>
        )}
      </div>
      {track.destinations.map(({ country, steps }) => (
        <SourcedSection
          key={country}
          id={destinationId(track.id, country)}
          heading={
            <span>
              <FlagLead code={country} />
              {words.country(country)}
            </span>
          }
          countLabel={t('recognition.steps', { count: steps.length })}
          items={steps.map((step, index) => ({
            id: step.id,
            overline: t('recognition.step', { number: index + 1 }),
            title: t(`recognition.item.${step.id}.title` as never),
            body: t(`recognition.item.${step.id}.body` as never),
            sources: step.sources,
          }))}
          words={words}
        />
      ))}
    </section>
  );
}
