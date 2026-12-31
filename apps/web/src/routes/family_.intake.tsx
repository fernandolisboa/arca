import {
  ApiError,
  isNewReference,
  maxIntakeTextLength,
  routes,
  type CaseIntakeDraftResponse,
  type CaseQuestions,
  type CaseView,
  type FamilyBrief,
} from '@arca/api-contract/client';
import { Button, ChoiceGroup, buttonClass, cardClass } from '@arca/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { answerCacher } from '../account-generation.js';
import { api, casePlaybackQuery, caseQuery, caseQuestionsQuery, familyBriefQuery } from '../api.js';
import { caseFailure, writeCase, type CaseFailure } from '../case.js';
import { CheckRow } from '../forms/check-row.js';
import { nameInput } from '../forms/inputs.js';
import { MembershipChoice } from '../forms/membership-choice.js';
import { TextField } from '../forms/text-field.js';
import { textLinkClass } from '../forms/text-link.js';
import {
  type IntakeChoices,
  type IntakeDraft,
  type IntakeList,
  type NewPerson,
  defaultChoices,
  edgeItems,
  inList,
  listId,
  namesReady,
  personItems,
  storedAnswers,
  wholeList,
} from '../intake/plan.js';
import { type IntakeProgress, freshProgress, saveIntake } from '../intake/save.js';
import { columnsClass, Page, PageLoading } from '../page.js';
import { passkeys } from '../platform.js';
import { useNames } from '../questions/editors.js';
import { useSentenceText } from '../questions/playback.js';
import { commonFailure, reach, type CommonFailure } from '../requests.js';
import { toggled } from '../sets.js';
import { useDateFormat } from '../use-date-format.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';

export const Route = createFileRoute('/family_/intake')({
  component: Intake,
  staticData: { title: 'shell.pages.brief' },
});

/**
 * The family brief's editor (ADR-0043): the member's own text about the family, kept for them
 * alone, and from the saved text the draft of facts to review (spec 0008, R4).
 */
function Intake() {
  const { t } = useTranslation();
  const session = useSession();
  const confirmed = session.data?.confirmed === true;
  const familyCase = useQuery({ ...caseQuery, enabled: confirmed });
  const inCase = familyCase.data?.case !== undefined && familyCase.data.case !== null;
  const questions = useQuery({ ...caseQuestionsQuery, enabled: confirmed && inCase });
  const brief = useQuery({ ...familyBriefQuery, enabled: confirmed && inCase });
  const title = t('intake.title');
  if (session.problem !== undefined) {
    return <SessionProblemPage title={title} session={session} signIn={t('intake.signIn')} />;
  }
  if (session.data === undefined)
    return <PageLoading title={title} lead={t('intake.lead')} side="end" />;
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
        <p>{t('intake.noCase')}</p>
        <Link to="/family" className={textLinkClass}>
          {t('family.title')}
        </Link>
      </Page>
    );
  }
  // A failed refetch keeps the cached data, so a review in progress stays on screen.
  if (
    (familyCase.data === undefined && familyCase.isError) ||
    (questions.data === undefined && questions.isError) ||
    (brief.data === undefined && brief.isError)
  ) {
    return (
      <Page narrow title={title}>
        <p>{t('intake.loadFailure')}</p>
        <Button
          onClick={() => {
            void familyCase.refetch();
            void questions.refetch();
            void brief.refetch();
          }}
        >
          {t('questions.retry')}
        </Button>
      </Page>
    );
  }
  const view = familyCase.data?.case;
  if (view === undefined || questions.data === undefined || brief.data === undefined) {
    return <PageLoading title={title} lead={t('intake.lead')} side="end" />;
  }
  return (
    <Page title={title} lead={t('intake.lead')}>
      <Drafting view={view} questions={questions.data} saved={brief.data.brief} />
    </Page>
  );
}

const draftCodes = [
  'not_found',
  'intake_unavailable',
  'intake_timeout',
  'intake_unparsable',
  'intake_failed',
] as const;
type DraftCode = (typeof draftCodes)[number];
type DraftFailure = CommonFailure | DraftCode;

const isDraftCode = (code: string): code is DraftCode =>
  (draftCodes as readonly string[]).includes(code);

const draftFailure = (error: unknown): DraftFailure =>
  commonFailure(error, ({ code }: ApiError) => (isDraftCode(code) ? code : undefined));

type BriefFailure = CommonFailure | 'not_found';
const briefFailure = (error: unknown): BriefFailure =>
  commonFailure(error, ({ code }: ApiError) => (code === 'not_found' ? code : undefined));

type StoredBrief = FamilyBrief['brief'];

/** What the editor is doing: nothing, saving, deleting, or asking for the facts. */
type Busy = 'save' | 'delete' | 'draft' | undefined;
type Outcome =
  | { readonly kind: 'saved' }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'briefFailure'; readonly reason: BriefFailure }
  | { readonly kind: 'draftFailure'; readonly reason: DraftFailure };

/** What a brief may cover, in the order the screen lists it. */
const briefTopics = ['who', 'work', 'wishes', 'limits', 'money', 'timing'] as const;

const panel = `${cardClass} flex flex-col gap-3 p-5`;

function Drafting({
  view,
  questions,
  saved: initial,
}: {
  readonly view: CaseView;
  readonly questions: CaseQuestions;
  readonly saved: StoredBrief;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const when = useDateFormat();
  const [saved, setSaved] = useState<StoredBrief>(initial);
  const [text, setText] = useState(initial?.text ?? '');
  const [draft, setDraft] = useState<CaseIntakeDraftResponse>();
  const [busy, setBusy] = useState<Busy>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const textId = useId();
  const hintId = useId();
  if (draft !== undefined) {
    return (
      <Review
        // A new draft starts its review afresh, with nothing saved yet.
        key={JSON.stringify(draft.draft)}
        draft={draft.draft}
        view={view}
        questions={questions}
        onRestart={() => {
          setDraft(undefined);
        }}
      />
    );
  }
  const run = (
    kind: Exclude<Busy, undefined>,
    work: (keepBrief: (next: FamilyBrief) => void) => Promise<void>,
  ) => {
    setOutcome(undefined);
    setBusy(kind);
    const cacheAnswer = answerCacher(queryClient);
    void work((next) => {
      cacheAnswer(familyBriefQuery, next);
      setSaved(next.brief);
    }).finally(() => {
      setBusy(undefined);
    });
  };
  const save = () => {
    run('save', (keepBrief) =>
      reach(api.call(routes.writeFamilyBrief, { text }))
        .then((next) => {
          keepBrief(next);
          setText(next.brief?.text ?? '');
          setOutcome({ kind: 'saved' });
        })
        .catch((error: unknown) => {
          setOutcome({ kind: 'briefFailure', reason: briefFailure(error) });
        }),
    );
  };
  const remove = () => {
    run('delete', (keepBrief) =>
      reach(api.call(routes.deleteFamilyBrief, {}))
        .then((next) => {
          keepBrief(next);
          setText('');
          setConfirmingDelete(false);
          setOutcome({ kind: 'deleted' });
        })
        .catch((error: unknown) => {
          setOutcome({ kind: 'briefFailure', reason: briefFailure(error) });
        }),
    );
  };
  const askForFacts = (from: string) => {
    run('draft', () =>
      reach(api.call(routes.draftCaseIntake, { text: from }))
        .then(setDraft)
        .catch((error: unknown) => {
          setOutcome({ kind: 'draftFailure', reason: draftFailure(error) });
        }),
    );
  };
  const length = text.trim().length;
  const unsaved = text.trim() !== (saved?.text ?? '');
  // The work running, else how the last one ended.
  const status = (() => {
    if (busy === 'save') return t('intake.saving');
    if (busy === 'delete') return t('intake.deleting');
    if (busy === 'draft') return t('intake.drafting');
    switch (outcome?.kind) {
      case undefined:
        return '';
      case 'saved':
        return t('intake.saved');
      case 'deleted':
        return t('intake.deleted');
      case 'briefFailure':
        return t('intake.briefFailure', { reason: outcome.reason });
      case 'draftFailure':
        return t('intake.failure', { reason: outcome.reason });
    }
  })();
  return (
    <div className={`grid items-start gap-6 ${columnsClass.end} lg:gap-8`}>
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="flex flex-col gap-2 rounded-control border border-line bg-soft p-3">
          <p>{t('intake.vendor')}</p>
          <p className="text-small text-muted">{t('intake.tip')}</p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={textId} className="font-medium">
            {t('intake.label')}
          </label>
          <textarea
            id={textId}
            aria-describedby={hintId}
            rows={18}
            maxLength={maxIntakeTextLength}
            required
            value={text}
            placeholder={t('intake.placeholder')}
            className="min-h-[18rem] rounded-control border border-line bg-surface p-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            onChange={(event) => {
              setText(event.currentTarget.value);
            }}
          />
          <p id={hintId} className="text-small text-muted">
            {t('intake.count', { count: text.length, max: maxIntakeTextLength })}
            {saved !== null &&
              ` · ${
                unsaved
                  ? t('intake.unsaved')
                  : t('intake.savedAt', { when: when.format(new Date(saved.updatedAt)) })
              }`}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button
            type="submit"
            disabled={busy !== undefined || length === 0 || !unsaved}
            aria-busy={busy === 'save'}
          >
            {t('intake.submit')}
          </Button>
          {saved !== null && (
            <Button
              variant="secondary"
              disabled={busy !== undefined || unsaved}
              aria-busy={busy === 'draft'}
              onClick={() => {
                askForFacts(saved.text);
              }}
            >
              {t('intake.facts')}
            </Button>
          )}
          {saved !== null && !unsaved && (
            <Link to="/reports" search={{ write: true }} className={buttonClass('secondary')}>
              {t('intake.report')}
            </Link>
          )}
        </div>
        <p
          role="status"
          className={
            outcome?.kind === 'briefFailure' || outcome?.kind === 'draftFailure'
              ? 'text-ink'
              : 'text-muted'
          }
        >
          {status}
        </p>
        {saved !== null && unsaved && (
          <p className="text-small text-muted">{t('intake.factsNeedSave')}</p>
        )}
      </form>
      <aside className="flex min-w-0 flex-col gap-4" aria-label={t('intake.asideLabel')}>
        <section className={panel}>
          <h2 className="text-lead font-semibold tracking-tight">{t('intake.what.title')}</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-muted">
            {briefTopics.map((item) => (
              <li key={item}>{t(`intake.what.${item}`)}</li>
            ))}
          </ul>
        </section>
        <section className={panel}>
          <h2 className="text-lead font-semibold tracking-tight">{t('intake.privacyTitle')}</h2>
          <p className="text-muted">{t('intake.privacy')}</p>
          {saved !== null &&
            (confirmingDelete ? (
              <div className="flex flex-col gap-2">
                <p className="font-medium">{t('intake.deleteConfirm')}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={busy !== undefined}
                    aria-busy={busy === 'delete'}
                    onClick={remove}
                  >
                    {t('intake.deleteYes')}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy !== undefined}
                    onClick={() => {
                      setConfirmingDelete(false);
                    }}
                  >
                    {t('intake.deleteNo')}
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className={buttonClass('quiet-danger')}
                disabled={busy !== undefined}
                onClick={() => {
                  setConfirmingDelete(true);
                }}
              >
                {t('intake.delete')}
              </button>
            ))}
        </section>
        <section className={panel}>
          <h2 className="text-lead font-semibold tracking-tight">{t('intake.confirm.title')}</h2>
          <p className="text-muted">{t('intake.confirm.body')}</p>
          <Link to="/family/questions" className={`${textLinkClass} self-start`}>
            {t('intake.toQuestions')}
          </Link>
        </section>
      </aside>
    </div>
  );
}

const lists: readonly IntakeList[] = ['citizenships', 'languages'];

function Review({
  draft,
  view,
  questions,
  onRestart,
}: {
  readonly draft: IntakeDraft;
  readonly view: CaseView;
  readonly questions: CaseQuestions;
  readonly onRestart: () => void;
}) {
  const { t, i18n } = useTranslation();
  const labels = useNames();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [choices, setChoices] = useState<IntakeChoices>(() => defaultChoices(draft));
  const progressRef = useRef<IntakeProgress>(freshProgress());
  // A failed save keeps the choices it started with, so a retry finishes the same writes.
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<CaseFailure>();
  const names = new Map(view.people.map(({ id, displayName }) => [id, displayName]));
  const nameOf = (ref: string): string => {
    const typed = choices.people.get(ref)?.displayName.trim() ?? '';
    if (typed !== '') return typed;
    const role = draft.people.find((person) => person.ref === ref)?.role ?? 'other';
    return names.get(ref) ?? t('intake.unnamed', { role });
  };
  const text = useSentenceText(new Map(draft.people.map(({ ref }) => [ref, nameOf(ref)])));
  const listFormat = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  const update = (change: Partial<IntakeChoices>) => {
    setChoices((before) => ({ ...before, ...change }));
  };
  const shown = draft.people.filter(
    (person) => isNewReference(person.ref) || personItems(person).length > 0,
  );
  const edges = edgeItems(draft, choices);
  if (shown.length === 0 && edges.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p>{t('intake.empty')}</p>
        <Button onClick={onRestart}>{t('intake.restart')}</Button>
      </div>
    );
  }
  const ready = namesReady(draft, choices);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        setLocked(true);
        setFailure(undefined);
        setPending(true);
        const cacheAnswer = answerCacher(queryClient);
        saveIntake(
          draft,
          choices,
          view,
          questions,
          {
            addPerson: (body) => writeCase(passkeys, routes.addCasePerson, body),
            answer: (body) => writeCase(passkeys, routes.answerCaseQuestions, body),
            relate: (body) => writeCase(passkeys, routes.addCaseRelationship, body),
          },
          progressRef.current,
        )
          .then(async (updated) => {
            if (!cacheAnswer(caseQuery, { case: updated })) return;
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: caseQuestionsQuery.queryKey }),
              queryClient.invalidateQueries({ queryKey: casePlaybackQuery.queryKey }),
            ]);
            await navigate({ to: '/family/questions' });
          })
          .catch((error: unknown) => {
            setFailure(caseFailure(error));
          })
          .finally(() => {
            setPending(false);
          });
      }}
    >
      <p className="text-muted">{t('intake.reviewLead')}</p>
      <fieldset disabled={locked || pending} className="grid items-start gap-6 md:grid-cols-2">
        {shown.map((person) => {
          const choice = choices.people.get(person.ref);
          const items = personItems(person);
          const stored = storedAnswers(questions, person.ref);
          return (
            <section
              key={person.ref}
              aria-label={nameOf(person.ref)}
              className="flex flex-col gap-3 rounded-control border border-line p-3"
            >
              <h3 className="font-display text-lead">{nameOf(person.ref)}</h3>
              {choice !== undefined && (
                <NewPersonFields
                  choice={choice}
                  onChange={(next) => {
                    update({ people: new Map(choices.people).set(person.ref, next) });
                  }}
                />
              )}
              {choice?.keep !== false &&
                items.map(({ id, sentence }) => (
                  <CheckRow
                    key={id}
                    label={text(sentence)}
                    checked={!choices.dropped.has(id)}
                    onChange={(on) => {
                      const list = lists.find((name) => inList(id, person.ref, name));
                      update({
                        dropped: toggled(choices.dropped, id, !on),
                        // A changed list needs confirming again.
                        whole:
                          list === undefined
                            ? choices.whole
                            : toggled(choices.whole, listId(person.ref, list), false),
                      });
                    }}
                  />
                ))}
              {choice?.keep !== false &&
                lists.map((list) => {
                  const id = listId(person.ref, list);
                  const kept = items.some(
                    (item) => inList(item.id, person.ref, list) && !choices.dropped.has(item.id),
                  );
                  if (!kept) return null;
                  const entries = wholeList(person, list, choices, stored.get(list)).map((entry) =>
                    list === 'citizenships'
                      ? labels.country(String(entry['country']))
                      : labels.language(String(entry['language'])),
                  );
                  return (
                    <div key={list} className="flex flex-col gap-1">
                      <CheckRow
                        label={t(`intake.whole.${list}`, {
                          name: nameOf(person.ref),
                          list: listFormat.format(entries),
                        })}
                        checked={choices.whole.has(id)}
                        onChange={(on) => {
                          update({ whole: toggled(choices.whole, id, on) });
                        }}
                      />
                      <p className="text-small text-muted">{t('intake.wholeHint')}</p>
                    </div>
                  );
                })}
            </section>
          );
        })}
        {edges.length > 0 && (
          <section
            aria-label={t('playback.relationships')}
            className="flex flex-col gap-3 rounded-control border border-line p-3"
          >
            <h3 className="font-display text-lead">{t('playback.relationships')}</h3>
            {edges.map(({ id, sentence }) => (
              <CheckRow
                key={id}
                label={text(sentence)}
                checked={!choices.dropped.has(id)}
                onChange={(on) => {
                  update({ dropped: toggled(choices.dropped, id, !on) });
                }}
              />
            ))}
          </section>
        )}
      </fieldset>
      <div className="flex flex-col sm:flex-row">
        <Button type="submit" disabled={pending || !ready} aria-busy={pending}>
          {locked ? t('questions.retry') : t('intake.save')}
        </Button>
      </div>
      <p role="status" className={failure === undefined ? 'text-muted' : 'text-ink'}>
        {pending
          ? t('family.saving')
          : failure !== undefined
            ? t('intake.saveFailure', { reason: failure })
            : ready
              ? ''
              : t('intake.needNames')}
      </p>
      {!locked && (
        <button type="button" className={buttonClass('quiet')} onClick={onRestart}>
          {t('intake.restart')}
        </button>
      )}
    </form>
  );
}

type KeepChoice = 'keep' | 'drop';

/** Keeps a proposed new person, with their name and whether they are in the plan, or drops them. */
function NewPersonFields({
  choice,
  onChange,
}: {
  readonly choice: NewPerson;
  readonly onChange: (choice: NewPerson) => void;
}) {
  const { t } = useTranslation();
  const keepChoices: readonly KeepChoice[] = ['keep', 'drop'];
  return (
    <div className="flex flex-col gap-3">
      <ChoiceGroup<KeepChoice>
        legend={t('intake.choice.legend')}
        choices={keepChoices.map((value) => ({ value, label: t(`intake.choice.${value}`) }))}
        value={choice.keep ? 'keep' : 'drop'}
        onChange={(next) => {
          onChange({ ...choice, keep: next === 'keep' });
        }}
      />
      {choice.keep && (
        <>
          <TextField
            label={t('family.name')}
            hint={t('intake.nameHint')}
            {...nameInput}
            value={choice.displayName}
            onChange={(event) => {
              onChange({ ...choice, displayName: event.currentTarget.value });
            }}
          />
          <MembershipChoice
            value={choice.caseMember ? 'member' : 'relative'}
            onChange={(next) => {
              onChange({ ...choice, caseMember: next === 'member' });
            }}
          />
        </>
      )}
    </div>
  );
}
