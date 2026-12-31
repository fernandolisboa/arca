import type { ApiError, VaultStatusResponse } from '@arca/api-contract/client';
import { EnvelopeNotOpenedError, EnvelopeNotSealedError } from '@arca/platform';
import { Button, buttonClass } from '@arca/ui';
import { WrongRecoverySecret } from '@arca/vault';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createLazyFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { vaultStatusQuery } from '../api.js';
import { DocumentsSection, OpenRetained } from '../documents-section.js';
import { recoveryCodeInput } from '../forms/inputs.js';
import { TextField } from '../forms/text-field.js';
import { formColumnClass, Page, PageColumns, LoadingBlocks } from '../page.js';
import { vaultDevice } from '../vault-device.js';
import { RecoveryCodeSheet } from '../recovery-code.js';
import { commonFailure, type CommonFailure } from '../requests.js';
import { SharingStateInvalid } from '../sharing.js';
import {
  confirmVaultSecret,
  replaceVaultSecret,
  RotatedVaultIdentity,
  rotateVault,
  setUpVault,
  unlockVault,
  WrongVaultIdentity,
  type NewSecret,
  type SecretScreen,
  type UnopenedVault,
} from '../vault.js';
import {
  lockVault,
  useUnlockedVault,
  vaultIdleMinutes,
  type UnlockedVault,
} from '../vault-session.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';
import { useHoldLeaving } from '../sign-out.js';

export const Route = createLazyFileRoute('/vault')({ component: Vault });

type VaultFailure =
  | CommonFailure
  | 'wrong_secret'
  | 'wrong_identity'
  | 'exists'
  | 'changed'
  | 'has_documents'
  | 'rotated_unopened'
  | 'sharing_invalid';

const vaultApiFailures: Partial<Record<string, VaultFailure>> = {
  vault_exists: 'exists',
  vault_changed: 'changed',
  vault_has_documents: 'has_documents',
  sharing_state_changed: 'changed',
};

function vaultFailure(error: unknown): VaultFailure {
  if (error instanceof WrongRecoverySecret) return 'wrong_secret';
  if (error instanceof WrongVaultIdentity) return 'wrong_identity';
  if (error instanceof RotatedVaultIdentity) return 'rotated_unopened';
  if (error instanceof SharingStateInvalid) return 'sharing_invalid';
  if (error instanceof EnvelopeNotOpenedError || error instanceof EnvelopeNotSealedError) {
    return 'cancelled';
  }
  return commonFailure(error, (apiError: ApiError) => vaultApiFailures[apiError.code]);
}

/** Runs one vault step with its waiting state and failure, as every button here does. */
function useStep() {
  const [waiting, setWaiting] = useState(false);
  const [failure, setFailure] = useState<VaultFailure>();
  const run = (step: () => Promise<void>) => {
    setFailure(undefined);
    setWaiting(true);
    step()
      .catch((error: unknown) => {
        setFailure(vaultFailure(error));
      })
      .finally(() => {
        setWaiting(false);
      });
  };
  return { waiting, failure, run };
}

/** Runs a step that ends with a new vault recovery secret, then shows the secret. */
type IssueSecret = (step: (screen: SecretScreen) => Promise<NewSecret>) => Promise<void>;

/** Whether the new secret put off was also due after a recovery or a new kit. */
interface Postponed {
  readonly resealDue: boolean;
}

/**
 * The vault (spec 0005, R2): set up on first use, opened with a passkey or, where the passkey
 * cannot, the vault recovery secret, and closed by hand, on sign-out or after 15 minutes idle.
 */
function Vault() {
  const { t } = useTranslation();
  const session = useSession();
  const accountId = session.data?.accountId;
  const status = useQuery({ ...vaultStatusQuery, enabled: session.data !== undefined });
  const unlocked = useUnlockedVault(accountId);
  const queryClient = useQueryClient();
  /** While a secret is being made: the status its step started from, which stays on screen. */
  const [making, setMaking] = useState<{
    status: VaultStatusResponse;
    unanswered: boolean;
    askAgain?: (() => void) | undefined;
  }>();
  const [secret, setSecret] = useState<NewSecret>();
  /** The secret just kept opens nothing: another device replaced it meanwhile. */
  const [replaced, setReplaced] = useState(false);
  /** A new secret offered because nobody confirmed the last one can wait for another unlock. */
  const [postponed, setPostponed] = useState<Postponed>();
  if (postponed !== undefined && unlocked === undefined) setPostponed(undefined);
  useHoldLeaving(making !== undefined || secret !== undefined);
  const leavingRef = useRef<AbortController>(undefined);
  useEffect(() => () => leavingRef.current?.abort(), []);
  const refreshStatus = () =>
    queryClient.invalidateQueries({ queryKey: vaultStatusQuery.queryKey });
  const issue: IssueSecret = async (step) => {
    if (status.data === undefined) return;
    const started = { status: status.data, unanswered: false };
    leavingRef.current = new AbortController();
    setMaking(started);
    try {
      const onUnanswered = (askAgain?: () => void) => {
        setMaking({ ...started, unanswered: true, askAgain });
      };
      setSecret(await step({ signal: leavingRef.current.signal, onUnanswered }));
    } finally {
      setMaking(undefined);
    }
    await refreshStatus();
  };

  const current = making?.status ?? status.data;
  const closedMeanwhile = current?.recipient != null && unlocked === undefined;

  if (session.problem !== undefined) {
    return (
      <SessionProblemPage title={t('vault.title')} session={session} signIn={t('vault.signIn')} />
    );
  }
  // Shown only once, so no answer about the vault's status may take its place.
  if (accountId !== undefined && secret !== undefined) {
    return (
      <Section lead={t('vault.kit.lead')}>
        <RecoveryCodeSheet
          part="vault"
          code={secret.secret}
          onSaved={async () => {
            const opens = await confirmVaultSecret(secret);
            // With the secret still up, so no screen shows from the status it just changed.
            await refreshStatus();
            setReplaced(!opens);
            setSecret(undefined);
          }}
        />
      </Section>
    );
  }
  if (accountId !== undefined && replaced) {
    return (
      <Section>
        <p role="status">{t('vault.kit.replaced')}</p>
        <Button
          onClick={() => {
            setReplaced(false);
          }}
        >
          {t('vault.kit.replacedContinue')}
        </Button>
      </Section>
    );
  }
  if (making !== undefined && (making.unanswered || closedMeanwhile)) {
    return (
      <Section>
        <p role="status">{t('vault.unanswered')}</p>
        {making.askAgain !== undefined && (
          <Button onClick={making.askAgain}>{t('vault.askAgain')}</Button>
        )}
      </Section>
    );
  }
  // A secret being made keeps its step, whatever the status says: this message suggests a reload,
  // which would lose the secret, and another step could start a second one.
  if (status.isError && making === undefined) {
    return (
      <Section>
        <p role="status">{t('vault.statusFailure')}</p>
      </Section>
    );
  }
  if (accountId === undefined || current === undefined) {
    // An open vault comes back as the wide page; otherwise the next screen is a step.
    return (
      <Section wide={unlocked !== undefined}>
        <LoadingBlocks />
      </Section>
    );
  }
  if (current.recipient === null) return <SetUp accountId={accountId} issue={issue} />;
  if (unlocked === undefined) {
    return <Locked accountId={accountId} status={current} onReset={refreshStatus} />;
  }
  const { resealDue, secretUnsaved, rotationDue } = current;
  const waits = postponed !== undefined && (postponed.resealDue || !resealDue);
  if ((resealDue || secretUnsaved) && !waits) {
    return (
      <MakeSecret
        vault={unlocked}
        status={current}
        issue={issue}
        onLater={() => {
          setPostponed({ resealDue });
        }}
      />
    );
  }
  return <Opened vault={unlocked} rotationDue={rotationDue} issue={issue} />;
}

function Section({
  lead,
  wide = false,
  children,
}: {
  readonly lead?: string;
  /** The opened vault lists documents; every other step is a short form. */
  readonly wide?: boolean;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Page title={t('vault.title')} lead={lead ?? t('vault.lead')}>
      {wide ? children : <div className={formColumnClass}>{children}</div>}
    </Page>
  );
}

/** One live region whose text changes, so each new state is announced. */
function StepStatus({ waiting, failure }: { waiting: boolean; failure: VaultFailure | undefined }) {
  const { t } = useTranslation();
  const message = waiting
    ? t('vault.waiting')
    : failure === undefined
      ? ''
      : t('vault.failure', { reason: failure });
  return (
    <p role="status" className={failure === undefined && !waiting ? 'text-muted' : 'text-ink'}>
      {message}
    </p>
  );
}

function SetUp({ accountId, issue }: { readonly accountId: string; readonly issue: IssueSecret }) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  return (
    <Section>
      <p>{t('vault.setUpLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          run(() => issue((screen) => setUpVault(vaultDevice, accountId, screen)));
        }}
      >
        {t('vault.setUp')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
    </Section>
  );
}

interface LockedProps {
  readonly accountId: string;
  readonly status: VaultStatusResponse;
  /** The vault was deleted, so the status changed. */
  readonly onReset: () => Promise<void>;
}

function Locked({ accountId, status: { resealDue, secretUnsaved }, onReset }: LockedProps) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  const [unopened, setUnopened] = useState<UnopenedVault>();
  if (unopened !== undefined) {
    return <EnterSecret unopened={unopened} onReset={onReset} />;
  }
  return (
    <Section>
      {(resealDue || secretUnsaved) && (
        <p>{t(resealDue ? 'vault.resealPending' : 'vault.unsavedPending')}</p>
      )}
      <p>{t('vault.unlockLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          run(async () => {
            setUnopened(await unlockVault(vaultDevice, accountId));
          });
        }}
      >
        {t('vault.unlock')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
    </Section>
  );
}

interface UnopenedProps extends Pick<LockedProps, 'onReset'> {
  readonly unopened: UnopenedVault;
}

function EnterSecret({ unopened, onReset }: UnopenedProps) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  const [secret, setSecret] = useState('');
  const [startingOver, setStartingOver] = useState(false);
  if (startingOver) {
    return (
      <StartOver
        unopened={unopened}
        onReset={onReset}
        onBack={() => {
          setStartingOver(false);
        }}
      />
    );
  }
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(() => unopened.openWithSecret(secret));
  };
  return (
    <Section>
      <p>{t('vault.secretLead')}</p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label={t('vault.kit.codeLabel')}
          {...recoveryCodeInput}
          value={secret}
          onChange={(event) => {
            setSecret(event.currentTarget.value);
          }}
        />
        <Button type="submit" disabled={waiting} aria-busy={waiting}>
          {t('vault.secretSubmit')}
        </Button>
      </form>
      <StepStatus waiting={waiting} failure={failure} />
      <Button
        variant="quiet"
        disabled={waiting}
        onClick={() => {
          setStartingOver(true);
        }}
      >
        {t('vault.startOver.open')}
      </Button>
    </Section>
  );
}

/** Deletes a vault nobody can open, which the server allows only while it holds no document. */
function StartOver({ unopened, onReset, onBack }: UnopenedProps & { readonly onBack: () => void }) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  return (
    <Section>
      <p>{t('vault.startOver.lead')}</p>
      <p className="text-muted">{t('vault.startOver.shared')}</p>
      <Button variant="secondary" disabled={waiting} onClick={onBack}>
        {t('vault.startOver.back')}
      </Button>
      <Button
        variant="quiet-danger"
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          run(async () => {
            await unopened.startOver();
            await onReset();
          });
        }}
      >
        {t('vault.startOver.confirm')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
    </Section>
  );
}

interface VaultStepProps {
  readonly vault: UnlockedVault;
  readonly rotationDue: boolean;
  readonly issue: IssueSecret;
}

/**
 * After an account recovery or a new recovery kit, the vault part of the kit comes next: a new
 * secret sealed in before it is shown (spec 0003, R6). After a recovery, a rotation does that too
 * and is offered first (ADR-0018). It also follows a secret nobody confirmed keeping. That one can
 * wait, and so can any once it needs an older identity that only the lost secret may open.
 */
function MakeSecret({
  vault,
  status: { resealDue, secretUnsaved, rotationDue },
  issue,
  onLater,
}: Omit<VaultStepProps, 'rotationDue'> & {
  readonly status: VaultStatusResponse;
  readonly onLater: () => void;
}) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  const canWait = secretUnsaved && (!resealDue || failure === 'rotated_unopened');
  const reseal = () => {
    run(() => issue((screen) => replaceVaultSecret(vaultDevice, vault, screen)));
  };
  return (
    <Section>
      {!resealDue && <p>{t('vault.unsavedLead')}</p>}
      {rotationDue ? (
        <>
          <p>{t(resealDue ? 'vault.resealRotateLead' : 'vault.rotationDue')}</p>
          <Button
            disabled={waiting}
            aria-busy={waiting}
            onClick={() => {
              run(() => issue((screen) => rotateVault(vaultDevice, vault, screen)));
            }}
          >
            {t('vault.rotate')}
          </Button>
          <button
            type="button"
            disabled={waiting}
            className={buttonClass('quiet')}
            onClick={reseal}
          >
            {t('vault.resealOnly')}
          </button>
        </>
      ) : (
        <>
          {resealDue && <p>{t('vault.resealLead')}</p>}
          <Button disabled={waiting} aria-busy={waiting} onClick={reseal}>
            {t('vault.reseal')}
          </Button>
        </>
      )}
      {canWait && (
        <Button variant="quiet" disabled={waiting} onClick={onLater}>
          {t('vault.unsavedLater')}
        </Button>
      )}
      <StepStatus waiting={waiting} failure={failure} />
      {failure === 'rotated_unopened' && <OpenRetained vault={vault} />}
    </Section>
  );
}

function Opened(props: VaultStepProps) {
  const { t } = useTranslation();
  return (
    <Section wide>
      <PageColumns
        side={
          <>
            <p role="status">{t('vault.opened', { minutes: vaultIdleMinutes })}</p>
            <Button
              onClick={() => {
                lockVault();
              }}
            >
              {t('vault.lock')}
            </Button>
            {props.rotationDue && <Rotate {...props} />}
          </>
        }
      >
        <DocumentsSection vault={props.vault} />
        {!props.rotationDue && <Rotate {...props} />}
      </PageColumns>
    </Section>
  );
}

function Rotate({ vault, rotationDue, issue }: VaultStepProps) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  return (
    <div className="flex flex-col items-start gap-3">
      {rotationDue && <p className="text-warn-ink">{t('vault.rotationDue')}</p>}
      <p className="text-muted">{t('vault.rotateLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          // The kit comes first: the new secret is already the only one sealed in.
          run(() => issue((screen) => rotateVault(vaultDevice, vault, screen)));
        }}
      >
        {t('vault.rotate')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
      {failure === 'rotated_unopened' && <OpenRetained vault={vault} />}
    </div>
  );
}
