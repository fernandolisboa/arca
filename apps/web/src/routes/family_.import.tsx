import {
  ApiError,
  feudoFigures,
  maxFeudoFileBytes,
  readFeudoSummary,
  routes,
  type FeudoPreview,
  type FeudoSummary,
} from '@arca/api-contract/client';
import { Button, buttonClass, cardClass, fieldControlClass } from '@arca/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useId, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  api,
  caseEvaluationsQuery,
  casePlaybackQuery,
  caseQuery,
  caseQuestionsQuery,
  sessionQuery,
} from '../api.js';
import { caseFailure, writeCase, type CaseFailure } from '../case.js';
import { confirmationOf, initialChoices, tally, type Choices } from '../finance-import/choices.js';
import { Review } from '../finance-import/review.js';
import { textLinkClass } from '../forms/text-link.js';
import { Page } from '../page.js';
import { passkeys } from '../platform.js';
import { reach } from '../requests.js';

export const Route = createFileRoute('/family_/import')({ component: FeudoImport });

/**
 * The Feudo summary file (ADR-0048): read on the person's device, each line checked against their
 * finances, and only what they confirm saved, on their own person.
 */
function FeudoImport() {
  const { t } = useTranslation();
  const session = useQuery(sessionQuery);
  const confirmed = session.data?.confirmed === true;
  const familyCase = useQuery({ ...caseQuery, enabled: confirmed });
  const inCase = familyCase.data?.case !== undefined && familyCase.data.case !== null;
  // The countries an income may come from are the ones the questionnaire offers.
  const questions = useQuery({ ...caseQuestionsQuery, enabled: confirmed && inCase });
  const title = t('feudoImport.title');
  if (session.isError) {
    return (
      <Page narrow title={title}>
        <p>{t('feudoImport.signIn')}</p>
        <Link to="/sign-in" className={textLinkClass}>
          {t('session.signIn')}
        </Link>
      </Page>
    );
  }
  if (!session.isSuccess) return <Page title={title} />;
  if (!confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  if (familyCase.data?.case === null) {
    return (
      <Page narrow title={title}>
        <p>{t('feudoImport.noCase')}</p>
        <Link to="/family" className={textLinkClass}>
          {t('family.title')}
        </Link>
      </Page>
    );
  }
  if (
    (familyCase.data === undefined && familyCase.isError) ||
    (questions.data === undefined && questions.isError && !(questions.error instanceof ApiError))
  ) {
    return (
      <Page narrow title={title}>
        <p>{t('feudoImport.loadFailure')}</p>
        <Button
          onClick={() => {
            void familyCase.refetch();
            void questions.refetch();
          }}
        >
          {t('feudoImport.retry')}
        </Button>
      </Page>
    );
  }
  if (questions.data === undefined) return <Page title={title} />;
  return (
    <Page title={title} lead={t('feudoImport.lead')}>
      <Importing countries={questions.data.countries} />
    </Page>
  );
}

const noChoices: Choices = { positions: new Map(), incomes: new Map() };

interface Opened {
  readonly summary: FeudoSummary;
  readonly preview: FeudoPreview;
}

type Refusal = 'not_summary' | 'unsupported_version' | 'invalid';

function Importing({ countries }: { readonly countries: readonly string[] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fileId = useId();
  const formId = useId();
  const [opened, setOpened] = useState<Opened>();
  const [choices, setChoices] = useState<Choices>(noChoices);
  const [refusal, setRefusal] = useState<Refusal>();
  const [failure, setFailure] = useState<CaseFailure>();
  const [pending, setPending] = useState<'reading' | 'saving'>();
  const [savedLines, setSavedLines] = useState<number>();

  const open = async (file: File) => {
    setRefusal(undefined);
    setFailure(undefined);
    setOpened(undefined);
    setSavedLines(undefined);
    setPending('reading');
    try {
      if (file.size > maxFeudoFileBytes) {
        setRefusal('invalid');
        return;
      }
      const read = readFeudoSummary(await file.text());
      if (!read.ok) {
        setRefusal(read.reason);
        return;
      }
      const { preview } = await reach(
        api.call(routes.previewFeudoImport, feudoFigures(read.summary)),
      );
      setOpened({ summary: read.summary, preview });
      setChoices(initialChoices(preview));
    } catch (error) {
      setFailure(caseFailure(error));
    } finally {
      setPending(undefined);
    }
  };

  const save = async (event: SubmitEvent<HTMLFormElement>, { summary, preview }: Opened) => {
    event.preventDefault();
    setFailure(undefined);
    setPending('saving');
    try {
      const confirmation = confirmationOf(feudoFigures(summary), preview, choices);
      const updated = await writeCase(passkeys, routes.importFeudoSummary, confirmation);
      queryClient.setQueryData(caseQuery.queryKey, { case: updated });
      await Promise.all(
        [caseQuestionsQuery, casePlaybackQuery, caseEvaluationsQuery].map(({ queryKey }) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      setOpened(undefined);
      setSavedLines(confirmation.positions.length + confirmation.incomes.length);
    } catch (error) {
      setFailure(caseFailure(error));
    } finally {
      setPending(undefined);
    }
  };

  const picker = (
    <div className="flex flex-col gap-1">
      <label htmlFor={fileId} className="font-medium">
        {opened === undefined ? t('feudoImport.pick.label') : t('feudoImport.pick.another')}
      </label>
      <input
        id={fileId}
        type="file"
        accept=".json,application/json"
        className={`${fieldControlClass} py-2`}
        disabled={pending !== undefined}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Cleared, so choosing the same file again reads it again.
          event.currentTarget.value = '';
          if (file !== undefined) void open(file);
        }}
      />
    </div>
  );
  const problem = (
    <p role="alert" className={(refusal ?? failure) ? 'text-danger-ink' : 'sr-only'}>
      {refusal !== undefined
        ? t(`feudoImport.refusal.${refusal}`)
        : failure !== undefined
          ? t('feudoImport.failure', { reason: failure })
          : ''}
    </p>
  );

  if (opened === undefined) {
    return (
      <div className="flex flex-col gap-5">
        {savedLines !== undefined && (
          <section className={`${cardClass} flex flex-col gap-3 p-4`} role="status">
            <h3 className="font-display text-lead">{t('feudoImport.saved.title')}</h3>
            <p>{t('feudoImport.saved.body', { count: savedLines })}</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/family/results" className={buttonClass('primary')}>
                {t('feudoImport.saved.results')}
              </Link>
              <Link to="/family/questions" className={buttonClass('secondary')}>
                {t('feudoImport.saved.questions')}
              </Link>
            </div>
          </section>
        )}
        <section className={`${cardClass} flex flex-col gap-4 p-4`}>
          <h3 className="font-display text-lead">{t('feudoImport.pick.title')}</h3>
          <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
            <div className="flex flex-col gap-2">
              <p>{t('feudoImport.pick.how')}</p>
              <p className="text-small text-muted">{t('feudoImport.pick.privacy')}</p>
            </div>
            {picker}
          </div>
          {pending === 'reading' && <p role="status">{t('feudoImport.pick.reading')}</p>}
          {problem}
        </section>
        <Link to="/family/questions" className={`${textLinkClass} self-start`}>
          {t('feudoImport.back')}
        </Link>
      </div>
    );
  }

  return (
    // The fields sit beside the save button, so they join its form by ID and not by nesting.
    <form
      id={formId}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        void save(event, opened);
      }}
    >
      <Review
        summary={opened.summary}
        preview={opened.preview}
        choices={choices}
        countries={countries}
        onChange={setChoices}
        save={
          <>
            <Button type="submit" disabled={pending !== undefined || tally(choices).chosen === 0}>
              {pending === 'saving' ? t('feudoImport.saving') : t('feudoImport.save')}
            </Button>
            {problem}
          </>
        }
        another={picker}
      />
    </form>
  );
}
