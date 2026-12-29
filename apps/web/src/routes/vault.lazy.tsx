import type { ApiError } from '@arca/api-contract/client';
import { EnvelopeNotOpenedError, EnvelopeNotSealedError } from '@arca/platform';
import { Button, buttonClass } from '@arca/ui';
import { WrongRecoverySecret } from '@arca/vault';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createLazyFileRoute } from '@tanstack/react-router';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { vaultStatusQuery } from '../api.js';
import { DocumentsSection, OpenRetained } from '../documents-section.js';
import { recoveryCodeInput } from '../forms/inputs.js';
import { TextField } from '../forms/text-field.js';
import { Page, PageColumns, LoadingBlocks } from '../page.js';
import { vaultDevice } from '../vault-device.js';
import { RecoveryCodeSheet } from '../recovery-code.js';
import { commonFailure, type CommonFailure } from '../requests.js';
import { SharingStateInvalid } from '../sharing.js';
import {
  replaceVaultSecret,
  RotatedVaultIdentity,
  rotateVault,
  setUpVault,
  unlockVault,
  WrongVaultIdentity,
  type SecretNeeded,
} from '../vault.js';
import {
  lockVault,
  useUnlockedVault,
  vaultIdleMinutes,
  type UnlockedVault,
} from '../vault-session.js';
import { useSession } from '../session.js';
import { SessionProblemPage } from '../session-problem.js';
import { useHoldSignOut } from '../sign-out.js';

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

/** A step that ends with a new vault recovery secret: the kit comes first, then the new status. */
function useSecretStep(onSecret: (secret: string) => void) {
  const queryClient = useQueryClient();
  const step = useStep();
  useHoldSignOut('vaultSecret', step.waiting);
  const runForSecret = (next: () => Promise<string>) => {
    step.run(async () => {
      onSecret(await next());
      await queryClient.invalidateQueries({ queryKey: vaultStatusQuery.queryKey });
    });
  };
  return { ...step, runForSecret };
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
  const [secret, setSecret] = useState<string>();
  useHoldSignOut('vaultSecret', secret !== undefined);

  if (session.problem !== undefined) {
    return (
      <SessionProblemPage title={t('vault.title')} session={session} signIn={t('vault.signIn')} />
    );
  }
  if (status.isError) {
    return (
      <Section>
        <p role="status">{t('vault.statusFailure')}</p>
      </Section>
    );
  }
  if (accountId === undefined || !status.isSuccess) {
    // An open vault comes back as the wide page; otherwise the next screen is a step.
    return (
      <Section step={unlocked === undefined} wide={unlocked !== undefined}>
        <LoadingBlocks />
      </Section>
    );
  }
  if (secret !== undefined) {
    return (
      <Section step lead={t('vault.kit.lead')}>
        <RecoveryCodeSheet
          part="vault"
          code={secret}
          onSaved={() => {
            setSecret(undefined);
            return Promise.resolve();
          }}
        />
      </Section>
    );
  }
  if (status.data.recipient === null) return <SetUp accountId={accountId} onSecret={setSecret} />;
  if (unlocked === undefined) {
    return <Locked accountId={accountId} resealDue={status.data.resealDue} />;
  }
  const { resealDue, rotationDue } = status.data;
  if (resealDue) {
    return <NewSecret vault={unlocked} rotationDue={rotationDue} onSecret={setSecret} />;
  }
  return <Opened vault={unlocked} rotationDue={rotationDue} onSecret={setSecret} />;
}

function Section({
  lead,
  wide = false,
  step = false,
  children,
}: {
  readonly lead?: string;
  /** A set-up, unlock or secret step: a short form under a plain title. */
  readonly step?: boolean;
  /** The opened vault lists documents; every other step is a short form. */
  readonly wide?: boolean;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Page
      narrow={!wide}
      compactHeader={step}
      title={t('vault.title')}
      lead={lead ?? t('vault.lead')}
    >
      {children}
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

function SetUp({
  accountId,
  onSecret,
}: {
  readonly accountId: string;
  readonly onSecret: (secret: string) => void;
}) {
  const { t } = useTranslation();
  const { waiting, failure, runForSecret } = useSecretStep(onSecret);
  return (
    <Section step>
      <p>{t('vault.setUpLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          runForSecret(() => setUpVault(vaultDevice, accountId));
        }}
      >
        {t('vault.setUp')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
    </Section>
  );
}

function Locked({
  accountId,
  resealDue,
}: {
  readonly accountId: string;
  readonly resealDue: boolean;
}) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  const [needed, setNeeded] = useState<SecretNeeded>();
  if (needed !== undefined) return <EnterSecret needed={needed} />;
  return (
    <Section step>
      {resealDue && <p>{t('vault.resealPending')}</p>}
      <p>{t('vault.unlockLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          run(async () => {
            setNeeded(await unlockVault(vaultDevice, accountId));
          });
        }}
      >
        {t('vault.unlock')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
    </Section>
  );
}

function EnterSecret({ needed }: { readonly needed: SecretNeeded }) {
  const { t } = useTranslation();
  const { waiting, failure, run } = useStep();
  const [secret, setSecret] = useState('');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(() => needed.openWithSecret(secret));
  };
  return (
    <Section step>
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
    </Section>
  );
}

interface VaultStepProps {
  readonly vault: UnlockedVault;
  readonly rotationDue: boolean;
  readonly onSecret: (secret: string) => void;
}

/**
 * After an account recovery or a new recovery kit, the vault part of the kit comes next: a new
 * secret sealed in before it is shown (spec 0003, R6). After a recovery, a rotation does that too
 * and is offered first (ADR-0018).
 */
function NewSecret({ vault, rotationDue, onSecret }: VaultStepProps) {
  const { t } = useTranslation();
  const { waiting, failure, runForSecret } = useSecretStep(onSecret);
  const reseal = () => {
    runForSecret(() => replaceVaultSecret(vaultDevice, vault));
  };
  return (
    <Section step>
      {rotationDue ? (
        <>
          <p>{t('vault.resealRotateLead')}</p>
          <Button
            disabled={waiting}
            aria-busy={waiting}
            onClick={() => {
              runForSecret(() => rotateVault(vaultDevice, vault));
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
          <p>{t('vault.resealLead')}</p>
          <Button disabled={waiting} aria-busy={waiting} onClick={reseal}>
            {t('vault.reseal')}
          </Button>
        </>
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

function Rotate({ vault, rotationDue, onSecret }: VaultStepProps) {
  const { t } = useTranslation();
  const { waiting, failure, runForSecret } = useSecretStep(onSecret);
  return (
    <div className="flex flex-col items-start gap-3">
      {rotationDue && <p className="text-warn-ink">{t('vault.rotationDue')}</p>}
      <p className="text-muted">{t('vault.rotateLead')}</p>
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          // The kit comes first: the new secret is already the only one sealed in.
          runForSecret(() => rotateVault(vaultDevice, vault));
        }}
      >
        {t('vault.rotate')}
      </Button>
      <StepStatus waiting={waiting} failure={failure} />
      {failure === 'rotated_unopened' && <OpenRetained vault={vault} />}
    </div>
  );
}
