import { type ReportAccess, type ReportReader, routes } from '@arca/api-contract/client';
import { Button, Icon, iconButtonClass } from '@arca/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { api, familyReportQuery, familyReportsQuery, reportAccessQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { reach } from '../requests.js';

/** Who reads one of the author's reports besides them, by name (#568). */
export function ReportReaders({
  readers,
  words,
}: {
  readonly readers: readonly ReportReader[];
  readonly words: KnowledgeWords;
}) {
  const { t, list } = words;
  return (
    <span>
      {readers.length === 0
        ? t('reports.onlyYou')
        : t('reports.sharedWith', { names: list(readers.map(({ name }) => name)) })}
    </span>
  );
}

/**
 * "Compartilhar": the author ticks the members of the case who may read the report. Each tick
 * gives or takes away access at once, so the dialog needs no save.
 */
export function ShareReport({
  reportId,
  title,
  words,
  variant = 'link',
}: {
  readonly reportId: string;
  readonly title: string;
  readonly words: KnowledgeWords;
  readonly variant?: 'link' | 'button';
}) {
  const { t } = words;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => {
    setOpen(true);
    dialogRef.current?.showModal();
  };
  return (
    <>
      {variant === 'button' ? (
        <Button variant="secondary" aria-haspopup="dialog" onClick={show}>
          {t('reports.share.open')}
        </Button>
      ) : (
        <button
          type="button"
          className={textLinkClass}
          aria-haspopup="dialog"
          aria-label={t('reports.share.openNamed', { title })}
          onClick={show}
        >
          {t('reports.share.open')}
        </button>
      )}
      <dialog
        ref={dialogRef}
        aria-label={t('reports.share.title')}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none flex-col rounded-t-card border border-line bg-surface p-0 text-left text-ink backdrop:bg-ink/40 open:flex sm:top-[12vh] sm:bottom-auto sm:mx-auto sm:max-h-[75vh] sm:w-[min(36rem,calc(100vw-2rem))] sm:rounded-card print:hidden"
        onClick={(event) => {
          // A click on the dialog itself is one on its backdrop: the panel inside fills the box.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onClose={() => {
          setOpen(false);
        }}
      >
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
          <div className="flex items-start gap-2">
            <h2 className="flex-1 font-display text-lead">{t('reports.share.title')}</h2>
            <button
              type="button"
              aria-label={t('reports.close')}
              className={`${iconButtonClass} text-muted hover:bg-soft`}
              onClick={() => dialogRef.current?.close()}
            >
              <Icon name="close" size={20} />
            </button>
          </div>
          <p className="text-small text-muted">{t('reports.share.lead')}</p>
          <p className="rounded-card bg-warn-bg p-3 text-small text-warn-ink">
            {t('reports.share.warning')}
          </p>
          {open && <SharePeople reportId={reportId} words={words} />}
          <div className="flex justify-end">
            <Button onClick={() => dialogRef.current?.close()}>{t('reports.share.done')}</Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function SharePeople({
  reportId,
  words,
}: {
  readonly reportId: string;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const queryClient = useQueryClient();
  const access = useQuery(reportAccessQuery(reportId));
  // A tick shows at once, before the API answers; its answer, or a failure, then settles it.
  const [ticked, setTicked] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const settle = (accountId: string) => {
    setTicked((before) => {
      const after = new Map(before);
      after.delete(accountId);
      return after;
    });
  };
  const change = useMutation({
    mutationFn: ({ accountId, shared }: { accountId: string; shared: boolean }) =>
      reach(
        api.call(shared ? routes.grantReportAccess : routes.revokeReportAccess, {
          reportId,
          accountId,
        }),
      ),
    onSuccess: (answer: ReportAccess, { accountId }) => {
      queryClient.setQueryData(reportAccessQuery(reportId).queryKey, answer);
      settle(accountId);
    },
    onError: (_error, { accountId }) => {
      settle(accountId);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: familyReportsQuery.queryKey, exact: true }),
        queryClient.invalidateQueries({ queryKey: familyReportQuery(reportId).queryKey }),
      ]);
    },
  });
  if (access.isError) {
    return (
      <p role="alert" className="text-small text-danger-ink">
        {t('reports.share.loadFailure')}
      </p>
    );
  }
  if (access.data === undefined) return null;
  if (access.data.people.length === 0) {
    return <p className="text-small">{t('reports.share.nobody')}</p>;
  }
  const { people } = access.data;
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1">
        {people.map((person) => (
          <PersonTick
            key={person.accountId}
            name={person.name}
            checked={ticked.get(person.accountId) ?? person.shared}
            disabled={change.isPending}
            onChange={(shared) => {
              setTicked((before) => new Map(before).set(person.accountId, shared));
              change.mutate({ accountId: person.accountId, shared });
            }}
          />
        ))}
      </ul>
      {change.isError && (
        <p role="alert" className="text-small text-danger-ink">
          {t('reports.share.failure')}
        </p>
      )}
    </div>
  );
}

function PersonTick({
  name,
  checked,
  disabled,
  onChange,
}: {
  readonly name: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <li className="flex min-h-touch items-center gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        className="size-5 accent-primary"
        onChange={(event) => {
          onChange(event.currentTarget.checked);
        }}
      />
      <label htmlFor={id} className="break-words">
        {name}
      </label>
    </li>
  );
}
