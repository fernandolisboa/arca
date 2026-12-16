import type { ReportDocument } from '@arca/api-contract/client';
import { Button, cardClass, fieldControlClass } from '@arca/ui';
import { useId, useRef, useState } from 'react';
import type { KnowledgeWords } from '../knowledge/words.js';

/**
 * "Baixar": the report as a file built in this browser from the stored document, with an optional
 * password that lives only in this dialog's state (ADR-0046). The PDF code loads on the first ask.
 */
export function ReportDownload({
  document,
  words,
}: {
  readonly document: ReportDocument;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const passwordId = useId();
  const noteId = useId();

  const forget = () => {
    setPassword('');
    setShown(false);
    setFailed(false);
  };
  const close = () => {
    dialogRef.current?.close();
  };
  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { downloadReportPdf } = await import('./pdf-file.js');
      await downloadReportPdf({ document, words, password });
      close();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => {
          dialogRef.current?.showModal();
        }}
      >
        {t('reports.download.menu')}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={forget}
        className={`${cardClass} m-auto w-[min(28rem,calc(100vw-2rem))] p-0 text-ink backdrop:bg-ink/40`}
      >
        <form
          className="flex flex-col gap-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void download();
          }}
        >
          <h2 id={titleId} className="font-display text-lead">
            {t('reports.download.title')}
          </h2>
          <p className="text-small text-muted">{t('reports.download.lead')}</p>
          <div className="flex flex-col gap-1">
            <label htmlFor={passwordId} className="text-small font-medium">
              {t('reports.download.password')}
            </label>
            <div className="flex gap-2">
              <input
                id={passwordId}
                type={shown ? 'text' : 'password'}
                autoComplete="new-password"
                spellCheck={false}
                value={password}
                aria-describedby={noteId}
                onChange={(event) => {
                  setPassword(event.target.value);
                }}
                className={`${fieldControlClass} min-w-0 flex-1`}
              />
              <Button
                variant="secondary"
                aria-pressed={shown}
                aria-controls={passwordId}
                onClick={() => {
                  setShown(!shown);
                }}
              >
                {t(shown ? 'reports.download.hide' : 'reports.download.show')}
              </Button>
            </div>
            <p id={noteId} className="text-caption text-muted">
              {t('reports.download.passwordNote')}
            </p>
          </div>
          {failed && (
            <p role="alert" className="text-small text-danger-ink">
              {t('reports.download.failure')}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              {t('reports.download.cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {t(busy ? 'reports.download.building' : 'reports.download.confirm')}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
