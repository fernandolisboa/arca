import {
  ApiError,
  answerCanBeUnknown,
  questionFlow,
  routes,
  unionQuestionsFromAge,
  type CaseQuestions,
  type CaseView,
  type QuestionId,
  type QuestionStep,
} from '@arca/api-contract/client';
import type { Messages } from '@arca/i18n';
import { Button, Disclosure, buttonClass, ScrollRow } from '@arca/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { answerCacher } from '../account-generation.js';
import { casePlaybackQuery, caseQuery, caseQuestionsQuery } from '../api.js';
import { caseFailure, writeCase, type CaseFailure } from '../case.js';
import { SelectField } from '../forms/select-field.js';
import { textLinkClass } from '../forms/text-link.js';
import { Page, PageLoading } from '../page.js';
import { passkeys } from '../platform.js';
import { QuestionEditor, type QuestionContext, businessesOf } from '../questions/editors.js';
import { sentAnswer } from '../questions/entry.js';
import { CaseSummary } from '../questions/playback.js';
import { type AskedQuestion, askedFirst, questionProgress } from '../questions/progress.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';

/**
 * A link may open one person's question, such as a family report's next step; one from the routes
 * also says so, for the way back.
 */
export function questionsSearch(search: Record<string, unknown>): {
  person?: string;
  question?: string;
  from?: 'routes';
} {
  const { person, question, from } = search;
  return {
    ...(typeof person === 'string' ? { person } : {}),
    ...(typeof question === 'string' ? { question } : {}),
    ...(from === 'routes' ? { from } : {}),
  };
}

export const Route = createFileRoute('/family_/questions')({
  validateSearch: questionsSearch,
  component: Questions,
  staticData: { title: 'shell.pages.questionnaire' },
});

type PersonQuestions = CaseQuestions['people'][number];
type Hinted = keyof Messages['questions']['hint'];

type DecisionRoute =
  | typeof routes.acceptAnswerProposal
  | typeof routes.declineAnswerProposal
  | typeof routes.withdrawAnswerProposal;

const definitions = new Map(questionFlow.map((question) => [question.id, question]));

/** The guided questions (spec 0007, R4): one step at a time, for each person the viewer keeps. */
function Questions() {
  const { t } = useTranslation();
  const session = useSession();
  const confirmed = session.data?.confirmed === true;
  const familyCase = useQuery({ ...caseQuery, enabled: confirmed });
  const questions = useQuery({ ...caseQuestionsQuery, enabled: confirmed });
  const title = t('questions.title');
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('questions.signIn')} />;
  }
  if (session.data === undefined) return <PageLoading title={title} lead={t('questions.lead')} />;
  if (!confirmed) {
    return (
      <Page narrow title={title}>
        <p>{t('session.unconfirmed')}</p>
      </Page>
    );
  }
  const outside =
    familyCase.data?.case === null ||
    (questions.error instanceof ApiError && questions.error.status === 404);
  if (outside) {
    return (
      <Page narrow title={title}>
        <p>{t('questions.noCase')}</p>
        <Link to="/family" className={textLinkClass}>
          {t('family.title')}
        </Link>
      </Page>
    );
  }
  if (familyCase.isError || questions.isError) {
    return (
      <Page narrow title={title}>
        <p>{t('questions.loadFailure')}</p>
        <Button
          onClick={() => {
            void familyCase.refetch();
            void questions.refetch();
          }}
        >
          {t('questions.retry')}
        </Button>
      </Page>
    );
  }
  const view = familyCase.data?.case;
  if (view === undefined || view === null || questions.data === undefined) {
    return <PageLoading title={title} lead={t('questions.lead')} />;
  }
  return (
    <Page title={title} lead={t('questions.lead')}>
      {questions.data.people.length === 0 ? (
        <>
          <p>{t('questions.noneKept')}</p>
          <Link to="/family" className={textLinkClass}>
            {t('questions.back')}
          </Link>
        </>
      ) : (
        <Answering view={view} questions={questions.data} />
      )}
    </Page>
  );
}

/** The first step with a question still open, or the first step. */
const openStep = (person: PersonQuestions): QuestionStep =>
  (
    person.steps.find((step) =>
      askedFirst(step.questions).some((question) => question.answer === undefined),
    ) ?? person.steps[0]
  )?.id ?? 'basics';

type Direction = 'next' | 'back';
type Notice =
  | 'questions.suggestion.accepted'
  | 'questions.suggestion.declined'
  | 'questions.proposal.withdrawn';
const backValue: Direction = 'back';

/** The row of people sits on the page on a phone and in a box from 640 px. */
const peopleFade = 'from-bg sm:from-surface';
/** The box sits on the frame, so the edge fades stay inside its border; `-mx-1` gives focus room. */
const peopleFrame =
  '-mx-1 rounded-control sm:overflow-hidden sm:border sm:border-line sm:bg-surface';

const personClass =
  'flex min-h-touch items-center gap-2 rounded-control border border-line px-3 font-medium transition-colors hover:bg-soft aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-on-primary sm:border-transparent';

function Answering({
  view,
  questions: loaded,
}: {
  readonly view: CaseView;
  readonly questions: CaseQuestions;
}) {
  const { t } = useTranslation();
  // Read here as well, so the render that starts a step over (`revision`) already has the answers
  // behind it: the page above learns of them on a later tick.
  const questions = useQuery({ ...caseQuestionsQuery, enabled: false }).data ?? loaded;
  const names = new Map(view.people.map((person) => [person.id, person.displayName]));
  const search = Route.useSearch();
  const linked = questions.people.find(({ personId }) => personId === search.person);
  const first =
    linked ?? questions.people.find(({ personId }) => personId === view.me) ?? questions.people[0];
  const [personId, setPersonId] = useState(first?.personId ?? '');
  const person = questions.people.find((entry) => entry.personId === personId) ?? first;
  /** The question a link asked for, until the viewer moves on from its step. */
  const [asked, setAsked] = useState(() =>
    // A link that names no person asks for the viewer's own question.
    linked !== undefined || search.person === undefined
      ? questionFlow.find(({ id }) => id === search.question)
      : undefined,
  );
  const [step, setStep] = useState<QuestionStep>(
    () => asked?.step ?? (person === undefined ? 'basics' : openStep(person)),
  );
  // Once per visit, so deciding a suggestion or closing the summary never pulls the person back.
  const router = useRouter();
  const openedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = openedRef.current;
    if (row === null) return;
    const control = row.querySelector<HTMLElement>('input, select, textarea, button');
    (control ?? row).focus({ preventScroll: true });
    const show = () => {
      row.scrollIntoView({ block: 'nearest' });
    };
    show();
    // With the questions already in the cache, the router returns the page to its top after this.
    return router.subscribe('onRendered', show);
  }, [router]);
  const [saved, setSaved] = useState(false);
  const [summary, setSummary] = useState(false);
  /** Bumped after a suggestion is decided or withdrawn, so the step opens on the new answers. */
  const [revision, setRevision] = useState(0);
  const waiting = new Map(view.people.map((entry) => [entry.id, entry.proposalsWaiting]));
  const [notice, setNotice] = useState<Notice>();
  const go = (next: QuestionStep) => {
    setStep(next);
    setAsked(undefined);
    setSaved(false);
    setNotice(undefined);
  };
  if (person === undefined) return null;
  const back =
    search.from === 'routes' ? (
      <Link to="/family/results" className={`${textLinkClass} self-start`}>
        {t('questions.backToRoutes')}
      </Link>
    ) : (
      <Link to="/family" className={textLinkClass}>
        {t('questions.back')}
      </Link>
    );
  const links = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <button
        type="button"
        className={buttonClass('quiet')}
        onClick={() => {
          setSummary(!summary);
        }}
      >
        {summary ? t('playback.hide') : t('playback.show')}
      </button>
      <Link to="/family/intake" className={textLinkClass}>
        {t('intake.open')}
      </Link>
      {back}
    </div>
  );
  if (summary) {
    return (
      <div className="flex flex-col gap-6">
        {links}
        <h3 className="font-display text-lead">{t('playback.title')}</h3>
        <CaseSummary
          people={view.people}
          kept={new Set(questions.people.filter(({ kept }) => kept).map((entry) => entry.personId))}
          onPick={(chosen, question) => {
            setPersonId(chosen);
            go(definitions.get(question)?.step ?? 'basics');
            setSummary(false);
          }}
        />
      </div>
    );
  }
  const at = person.steps.findIndex(({ id }) => id === step);
  const current = person.steps[at] ?? person.steps[0];
  if (current === undefined) return null;
  const context: QuestionContext = {
    personId: person.personId,
    names,
    countries: questions.countries,
    formerCountries: questions.formerCountries,
    occupations: questions.occupations,
    businesses: businessesOf(
      person.steps.flatMap((entry) => entry.questions).find((question) => question.id === 'assets')
        ?.answer,
    ),
    studyFields: questions.studyFields,
    forOther: !person.kept,
  };
  const choosePerson = (chosen: string) => {
    setPersonId(chosen);
    const next = questions.people.find((entry) => entry.personId === chosen);
    if (next !== undefined) go(openStep(next));
  };
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {search.from === 'routes' && back}
      {questions.people.length > 1 && (
        <nav aria-label={t('questions.person')} className="flex items-center gap-3">
          <h3 className="shrink-0 text-small text-muted max-sm:sr-only">{t('questions.person')}</h3>
          <ScrollRow
            current={person.personId}
            fadeClass={peopleFade}
            frameClassName={peopleFrame}
            className="flex min-w-0 gap-1 overflow-x-auto px-1 py-1"
          >
            {questions.people.map((entry) => {
              const all = entry.steps.flatMap(({ questions: asked }) => asked);
              return (
                <li key={entry.personId} className="shrink-0">
                  <button
                    type="button"
                    aria-current={entry.personId === person.personId ? 'true' : undefined}
                    className={personClass}
                    onClick={() => {
                      choosePerson(entry.personId);
                    }}
                  >
                    {names.get(entry.personId) ?? ''}
                    <span className="text-small font-normal">
                      {t('questions.stepProgress', {
                        ...questionProgress(all),
                      })}
                    </span>
                    {(waiting.get(entry.personId) ?? 0) > 0 && (
                      <span className="rounded-full bg-warn-bg px-2 text-small text-ink">
                        {t('questions.waiting', { count: waiting.get(entry.personId) ?? 0 })}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ScrollRow>
        </nav>
      )}
      <nav aria-label={t('questions.stepsTitle')}>
        <div className="flex flex-col gap-2 lg:hidden">
          <SelectField
            label={t('questions.stepsTitle')}
            labelHidden
            value={current.id}
            options={person.steps.map(({ id, questions: asked }, index) => ({
              value: id,
              label: t('questions.stepOption', {
                position: index + 1,
                steps: person.steps.length,
                step: t(`questions.steps.${id}`),
                ...questionProgress(asked),
              }),
            }))}
            onChange={(chosen) => {
              const found = person.steps.find(({ id }) => id === chosen);
              if (found !== undefined) go(found.id);
            }}
          />
          <div className="h-1.5 overflow-hidden rounded-full bg-track" aria-hidden>
            <div
              className="h-full bg-accent"
              style={{ width: `${String(((at + 1) / person.steps.length) * 100)}%` }}
            />
          </div>
        </div>
        <ol
          className="grid gap-2 max-lg:hidden"
          style={{ gridTemplateColumns: `repeat(${String(person.steps.length)}, minmax(0, 1fr))` }}
        >
          {person.steps.map(({ id, questions: asked }) => {
            const progress = questionProgress(asked);
            const done = progress.total > 0 && progress.answered === progress.total;
            return (
              <li key={id} className="flex">
                <button
                  type="button"
                  aria-current={id === current.id ? 'step' : undefined}
                  className={`flex min-h-touch w-full flex-col border-t-4 pt-2 text-left hover:text-ink aria-[current=step]:border-accent aria-[current=step]:font-medium ${done ? 'border-ok-ink' : 'border-line'}`}
                  onClick={() => {
                    go(id);
                  }}
                >
                  <span>{t(`questions.steps.${id}`)}</span>
                  <span className="text-small font-normal text-muted">
                    {t('questions.progress', progress)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      {!person.kept && (
        <p className="rounded-control border border-line bg-soft px-4 py-3">
          {t('questions.forOther', { name: names.get(person.personId) ?? '' })}
        </p>
      )}
      {current.id === 'finances' && person.personId === view.me && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line bg-soft px-4 py-3">
          {t('feudoImport.offer')}
          <Link to="/family/import" className={textLinkClass}>
            {t('feudoImport.open')}
          </Link>
        </p>
      )}
      <StepForm
        key={`${person.personId}:${current.id}:${String(revision)}`}
        name={names.get(person.personId) ?? ''}
        me={view.me}
        step={current}
        opened={asked?.id}
        openedRef={openedRef}
        position={at + 1}
        steps={person.steps.length}
        context={context}
        next={person.steps[at + 1]?.id}
        first={at === 0}
        onSaved={(direction) => {
          const next = person.steps[direction === 'back' ? at - 1 : at + 1];
          if (next !== undefined) go(next.id);
          setSaved(true);
          setNotice(undefined);
        }}
        onDecided={(notice) => {
          setRevision((before) => before + 1);
          setNotice(notice);
        }}
      />
      <p role="status" className="text-muted">
        {notice !== undefined ? t(notice) : saved ? t('questions.saved') : ''}
      </p>
      {links}
    </div>
  );
}

function StepForm({
  name,
  me,
  step,
  opened,
  openedRef,
  position,
  steps,
  context,
  next,
  first,
  onSaved,
  onDecided,
}: {
  readonly name: string;
  /** The viewer's own person. */
  readonly me: string;
  readonly step: PersonQuestions['steps'][number];
  /** The question a link asked for: it is marked, and never behind a closed fold. */
  readonly opened: QuestionId | undefined;
  readonly openedRef: RefObject<HTMLDivElement | null>;
  readonly position: number;
  readonly steps: number;
  readonly context: QuestionContext;
  readonly next: QuestionStep | undefined;
  readonly first: boolean;
  /** After the step is saved, by the button that sent it: on to the next step, or back. */
  readonly onSaved: (direction: Direction) => void;
  /** After a suggestion is accepted or declined, or the viewer's own withdrawn, once refetched. */
  readonly onDecided: (notice: Notice) => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<ReadonlyMap<QuestionId, unknown>>(
    () => new Map(step.questions.map((question) => [question.id, question.answer])),
  );
  const [saved] = useState<ReadonlyMap<QuestionId, unknown>>(
    () => new Map(step.questions.map((question) => [question.id, question.answer])),
  );
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<CaseFailure>();
  /** Runs one write, then refetches the case's questions before `done`. */
  const run = (written: Promise<CaseView | null>, done: () => void) => {
    setFailure(undefined);
    setPending(true);
    const cacheAnswer = answerCacher(queryClient);
    written
      .then(async (updated) => {
        if (!cacheAnswer(caseQuery, { case: updated })) return;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: caseQuestionsQuery.queryKey }),
          queryClient.invalidateQueries({ queryKey: casePlaybackQuery.queryKey }),
        ]);
        done();
      })
      .catch((error: unknown) => {
        setFailure(caseFailure(error));
      })
      .finally(() => {
        setPending(false);
      });
  };
  const decide = (route: DecisionRoute, proposalId: string, notice: Notice) => {
    run(writeCase(passkeys, route, { proposalId }), () => {
      onDecided(notice);
    });
  };
  const ownerName = context.names.get(context.personId) ?? '';
  const later = step.questions.filter((question) => question.later === true);
  const questionRow = (asked: AskedQuestion) => {
    const definition = definitions.get(asked.id);
    if (definition === undefined) return null;
    const hintKey = `questions.hint.${asked.id}`;
    const legend = t(`questions.asked.${asked.id}`, { name });
    const hint = i18n.exists(hintKey) ? t(`questions.hint.${asked.id as Hinted}`) : undefined;
    return (
      <div
        key={asked.id}
        {...(asked.id === opened ? { ref: openedRef, tabIndex: -1 } : {})}
        className={`grid scroll-mt-24 scroll-mb-40 gap-x-10 gap-y-3 px-4 py-5 ${asked.id === opened ? 'bg-soft' : ''} md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:px-6 ${asked.suggestions === undefined ? '' : 'lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)_minmax(0,6fr)] lg:gap-x-8'}`}
      >
        {/* The editor keeps the question and hint as its own label for screen readers. */}
        <div aria-hidden className="flex flex-col gap-1">
          <p className="font-medium">{legend}</p>
          {hint !== undefined && <p className="text-small text-muted">{hint}</p>}
        </div>
        <div className="min-w-0">
          {asked.answeredBy !== undefined && (
            <p className="mb-2 text-small font-medium text-muted">
              {asked.answeredBy === me
                ? t('questions.answeredByYou')
                : t('questions.answeredBy', {
                    name: context.names.get(asked.answeredBy) ?? '',
                  })}
            </p>
          )}
          <QuestionEditor
            questionId={asked.id}
            input={definition.input}
            legend={legend}
            {...(hint === undefined ? {} : { hint })}
            value={drafts.get(asked.id)}
            stored={asked.answer}
            {...(asked.related === undefined ? {} : { related: asked.related })}
            {...(asked.withoutCustody === undefined
              ? {}
              : { withoutCustody: asked.withoutCustody })}
            canBeUnknown={answerCanBeUnknown(definition)}
            context={context}
            onChange={(value) => {
              setDrafts((before) => new Map(before).set(asked.id, value));
            }}
          />
          {asked.proposal !== undefined && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
              {/* An open proposal that counts as the answer waits for nobody's decision. */}
              {!(asked.proposal.status === 'open' && asked.answeredBy === me) && (
                <p className="text-muted">
                  {t(`questions.proposal.${asked.proposal.status}`, { name: ownerName })}
                </p>
              )}
              {asked.proposal.status === 'open' && (
                <button
                  type="button"
                  className={buttonClass('quiet')}
                  disabled={pending}
                  onClick={() => {
                    if (asked.proposal === undefined) return;
                    decide(
                      routes.withdrawAnswerProposal,
                      asked.proposal.id,
                      'questions.proposal.withdrawn',
                    );
                  }}
                >
                  {t('questions.proposal.withdraw')}
                </button>
              )}
            </div>
          )}
        </div>
        {asked.suggestions !== undefined && (
          <div className="flex min-w-0 flex-col gap-3 md:col-start-2 lg:col-start-3 lg:row-start-1">
            {asked.suggestions.map((suggestion) => {
              const from = t('questions.suggestion.from', {
                name: context.names.get(suggestion.by) ?? '',
              });
              return (
                <section
                  key={suggestion.id}
                  aria-label={from}
                  className="flex flex-col gap-3 rounded-control border border-warn-bg bg-warn-bg/40 p-4"
                >
                  <p className="text-small font-medium">{from}</p>
                  {suggestion.answer === undefined ? (
                    <p className="text-small text-muted">{t('questions.suggestion.stale')}</p>
                  ) : (
                    <fieldset disabled className="min-w-0">
                      <QuestionEditor
                        questionId={asked.id}
                        input={definition.input}
                        legend={t('questions.suggestion.legend', {
                          name: context.names.get(suggestion.by) ?? '',
                          question: legend,
                        })}
                        value={suggestion.answer}
                        stored={suggestion.answer}
                        {...(asked.related === undefined ? {} : { related: asked.related })}
                        {...(asked.withoutCustody === undefined
                          ? {}
                          : { withoutCustody: asked.withoutCustody })}
                        canBeUnknown={false}
                        context={context}
                        onChange={() => undefined}
                      />
                    </fieldset>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {suggestion.answer !== undefined && (
                      <Button
                        disabled={pending}
                        onClick={() => {
                          decide(
                            routes.acceptAnswerProposal,
                            suggestion.id,
                            'questions.suggestion.accepted',
                          );
                        }}
                      >
                        {t('questions.suggestion.accept')}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      disabled={pending}
                      onClick={() => {
                        decide(
                          routes.declineAnswerProposal,
                          suggestion.id,
                          'questions.suggestion.declined',
                        );
                      }}
                    >
                      {t('questions.suggestion.decline')}
                    </Button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  };
  return (
    <form
      className="flex flex-col rounded-card border border-line bg-surface"
      aria-label={t(`questions.steps.${step.id}`)}
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const direction: Direction =
          event.nativeEvent.submitter?.getAttribute('value') === backValue ? 'back' : 'next';
        // A question left untouched is not an answer; for another person, neither is an unchanged one.
        const answers = step.questions
          .filter(({ id }) => {
            const draft = drafts.get(id);
            if (!context.forOther) return draft !== undefined || saved.get(id) !== undefined;
            return draft !== undefined && JSON.stringify(draft) !== JSON.stringify(saved.get(id));
          })
          .map(({ id }) => ({
            questionId: id,
            answer: sentAnswer(drafts.get(id) ?? null, saved.get(id)),
          }));
        if (answers.length === 0) {
          onSaved(direction);
          return;
        }
        run(
          writeCase(passkeys, routes.answerCaseQuestions, { personId: context.personId, answers }),
          () => {
            onSaved(direction);
          },
        );
      }}
    >
      <h3 className="sr-only">{t(`questions.steps.${step.id}`)}</h3>
      <div className="flex flex-col divide-y divide-line">
        {askedFirst(step.questions).map(questionRow)}
        {later.length > 0 && (
          <Disclosure
            title={t('questions.later.title', { name: ownerName })}
            level={4}
            defaultOpen={later.some(
              ({ id, suggestions }) => id === opened || suggestions !== undefined,
            )}
            className="py-2 *:px-4 md:*:px-6"
          >
            <p className="max-w-prose text-small text-muted">
              {t('questions.later.body', { name: ownerName, age: unionQuestionsFromAge })}
            </p>
            <div className="-mx-4 flex flex-col divide-y divide-line md:-mx-6">
              {later.map(questionRow)}
            </div>
          </Disclosure>
        )}
      </div>
      <div className="sticky bottom-[var(--shell-bottom,0px)] z-10 flex flex-wrap items-center gap-3 rounded-b-card border-t border-line bg-soft px-4 py-3 md:px-6">
        <p
          className={`text-small max-sm:w-full sm:mr-auto ${failure === undefined && !pending ? 'text-muted max-sm:sr-only' : 'text-ink'}`}
        >
          <span role="status">
            {pending
              ? t('family.saving')
              : failure === undefined
                ? ''
                : t('questions.failure', { reason: failure })}
          </span>
          {!pending &&
            failure === undefined &&
            t('questions.position', {
              position,
              steps,
              ...questionProgress(step.questions),
            })}
        </p>
        {!first && (
          <span className="max-sm:shrink-0">
            <Button type="submit" value={backValue} variant="secondary" disabled={pending}>
              {t('questions.previous')}
            </Button>
          </span>
        )}
        <span className="max-sm:flex max-sm:flex-1 max-sm:*:flex-1">
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {next === undefined
              ? t('questions.save')
              : t('questions.next', { step: t(`questions.steps.${next}`) })}
          </Button>
        </span>
      </div>
    </form>
  );
}
