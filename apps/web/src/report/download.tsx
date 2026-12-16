import type { ReportDocument } from '@arca/api-contract/client';
import { Button, cardClass, fieldControlClass } from '@arca/ui';
import { useId, useRef, useState } from 'react';
import type { KnowledgeWords } from '../knowledge/words.js';
import { useCopy } from '../use-copy.js';
import {
  isRefusedPassword,
  minPasswordLength,
  passwordProblem,
  suggestedPassword,
} from './file-password.js';

type Failure = 'short' | 'refused' | 'failed';

/**
 * "Baixar": the report as a file built in this browser from the stored document. Arca suggests a
 * random password, which lives only in this dialog's state (ADR-0046); the PDF code loads on the
 * first ask.
 */
export function ReportDownload({
  document,
  words,
  notice,
}: {
  readonly document: ReportDocument;
  readonly words: KnowledgeWords;
  /** A notice the reader's page shows above the report, such as its being out of date. */
  readonly notice: string | null;
}) {
  const { t } = words;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const clipboard = useCopy(password);
  const titleId = useId();
  const passwordId = useId();
  const noteId = useId();

  const open = () => {
    setPassword(suggestedPassword());
    setShown(true);
    setFailure(null);
    dialogRef.current?.showModal();
  };
  const forget = () => {
    setPassword('');
    setFailure(null);
  };
  const download = async () => {
    if (passwordProblem(password) !== null) {
      setFailure('short');
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const { downloadReportPdf } = await import('./pdf-file.js');
      await downloadReportPdf({ document, words, password, notice });
      dialogRef.current?.close();
    } catch (error) {
      setFailure(isRefusedPassword(error) ? 'refused' : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={open}>
        {t('reports.download.menu')}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={forget}
        onCancel={(event) => {
          // A file being built still saves, so the dialog stays until it has.
          if (busy) event.preventDefault();
        }}
        className={`${cardClass} m-auto w-[min(32rem,calc(100vw-2rem))] p-0 text-ink backdrop:bg-ink/40`}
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
          <fieldset disabled={busy} className="flex flex-col gap-2">
            <label htmlFor={passwordId} className="text-small font-medium">
              {t('reports.download.password')}
            </label>
            <input
              id={passwordId}
              type={shown ? 'text' : 'password'}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={password}
              aria-describedby={noteId}
              aria-invalid={failure === 'short' || failure === 'refused'}
              onChange={(event) => {
                // A password the reader types is their own: keep it off screen and out of keyboard learning.
                setShown(false);
                setPassword(event.target.value);
                setFailure(null);
              }}
              className={`${fieldControlClass} font-mono tracking-wide`}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={clipboard.copy} disabled={password === ''}>
                {t('reports.download.copy')}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setPassword(suggestedPassword());
                  setFailure(null);
                }}
              >
                {t('reports.download.another')}
              </Button>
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
            <p role="status" className="text-caption text-muted">
              {clipboard.state === 'idle'
                ? ''
                : t('reports.download.copied', { state: clipboard.state })}
            </p>
            <div id={noteId} className="flex flex-col gap-1 text-caption text-muted">
              <p>{t('reports.download.keep')}</p>
              <p>{t('reports.download.own', { n: minPasswordLength })}</p>
            </div>
          </fieldset>
          {failure !== null && (
            <p role="alert" className="text-small text-danger-ink">
              {t('reports.download.failure', { reason: failure, n: minPasswordLength })}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                dialogRef.current?.close();
              }}
            >
              {t('reports.download.cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {t(
                busy
                  ? 'reports.download.building'
                  : password === ''
                    ? 'reports.download.confirmOpen'
                    : 'reports.download.confirm',
              )}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
