import { ApiError, documentQuota, maxDocumentBytes } from '@arca/api-contract/client';
import { Button, EmptyState } from '@arca/ui';
import { WrongRecoverySecret } from '@arca/vault';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FlagLead } from './country-flag.js';
import { BringFromVault, CountryRail, DocumentCountryChips } from './country-shelves.js';
import {
  allDocuments,
  countryShelves,
  documentsToBring,
  inView,
  unfiledDocuments,
  type CountryView,
} from './document-countries.js';
import {
  addDocument,
  deleteDocument,
  DocumentNotOpened,
  documentsQuery,
  DocumentTooLarge,
  fileUnderCountry,
  ReplacementRefused,
  saveDocument,
  type OpenedDocument,
} from './documents.js';
import type { CountryOptionGroup } from './forms/country-field.js';
import { recoveryCodeInput } from './forms/inputs.js';
import { TextField } from './forms/text-field.js';
import { dangerLinkClass, textLinkClass } from './forms/text-link.js';
import { filePicking, passkeys } from './platform.js';
import { useNames } from './questions/editors.js';
import { commonFailure, type CommonFailure } from './requests.js';
import { SharePanel } from './share-panel.js';
import {
  confirmSharingState,
  moveDocuments,
  shareDocument,
  sharingQuery,
  SharingStateInvalid,
} from './sharing.js';
import type { Sharing } from './share-recipients.js';
import { useDateFormat } from './use-date-format.js';
import { NothingRetained, openRetained, type SecretNeeded } from './vault.js';
import { vaultDevice } from './vault-device.js';
import type { UnlockedVault } from './vault-session.js';

type Done =
  | 'added'
  | 'saved'
  | 'deleted'
  | 'shared'
  | 'confirmed'
  | 'moved'
  | 'opened'
  | 'brought'
  | 'filed'
  | 'unfiled';
type DocumentFailure =
  | CommonFailure
  | 'too_large'
  | 'quota'
  | 'changed'
  | 'not_opened'
  | 'unconfirmed'
  | 'not_shared'
  | 'sharing_invalid'
  | 'nothing_retained'
  | 'wrong_secret';

const documentApiFailures: Partial<Record<string, DocumentFailure>> = {
  document_quota: 'quota',
  account_unconfirmed: 'unconfirmed',
  // The vault was reset or set up again elsewhere since this device opened it.
  not_found: 'changed',
  // Another device changed the vault or the sharing state since this one read it.
  vault_changed: 'changed',
  sharing_state_changed: 'changed',
  // A person lost their link since the list was read.
  not_linked: 'not_shared',
};

function documentFailure(error: unknown): DocumentFailure {
  if (error instanceof DocumentTooLarge) return 'too_large';
  if (error instanceof DocumentNotOpened) return 'not_opened';
  if (error instanceof ReplacementRefused) return 'not_shared';
  if (error instanceof SharingStateInvalid) return 'sharing_invalid';
  if (error instanceof NothingRetained) return 'nothing_retained';
  if (error instanceof WrongRecoverySecret) return 'wrong_secret';
  return commonFailure(error, (apiError: ApiError) => documentApiFailures[apiError.code]);
}

const sizeUnits = [
  ['gigabyte', 1024 ** 3],
  ['megabyte', 1024 ** 2],
  ['kilobyte', 1024],
] as const;

/** Sizes in binary units, as the limits are set, so a file at the limit reads as the limit. */
function useSize() {
  const { i18n } = useTranslation();
  return (bytes: number) => {
    const [unit, scale] = sizeUnits.find(([, of]) => bytes >= of) ?? sizeUnits[2];
    return new Intl.NumberFormat(i18n.language, {
      style: 'unit',
      unit,
      maximumFractionDigits: 1,
    }).format(Math.max(bytes / scale, 0.1));
  };
}

function useFailureMessage() {
  const { t } = useTranslation();
  const size = useSize();
  return (failure: DocumentFailure) =>
    t('vault.documents.failure', {
      reason: failure,
      maxSize: size(maxDocumentBytes),
      maxDocuments: documentQuota.documents,
      maxBytes: size(documentQuota.bytes),
    });
}

/**
 * Opens on this device the identities a rotation replaced (spec 0005, R4): from this passkey's
 * envelopes, or else with the kit's secret.
 */
export function OpenRetained({
  vault,
  onOpened,
}: {
  readonly vault: UnlockedVault;
  readonly onOpened?: () => void;
}) {
  const { t } = useTranslation();
  const failureMessage = useFailureMessage();
  const [waiting, setWaiting] = useState(false);
  const [failure, setFailure] = useState<DocumentFailure>();
  const [opened, setOpened] = useState(false);
  const [needed, setNeeded] = useState<SecretNeeded>();
  const [secret, setSecret] = useState('');

  const step = (run: () => Promise<SecretNeeded | undefined>) => {
    setFailure(undefined);
    setWaiting(true);
    run()
      .then((next) => {
        setNeeded(next);
        if (next !== undefined) return;
        setSecret('');
        setOpened(true);
        onOpened?.();
      })
      .catch((error: unknown) => {
        setFailure(documentFailure(error));
      })
      .finally(() => {
        setWaiting(false);
      });
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (needed === undefined) return;
    const pending = needed;
    step(async () => {
      await pending.openWithSecret(secret);
      return undefined;
    });
  };

  const message = waiting
    ? t('vault.documents.working')
    : failure !== undefined
      ? failureMessage(failure)
      : // A caller told of the opening says so itself, so it is announced once.
        opened && onOpened === undefined
        ? t('vault.documents.done', { done: 'opened' })
        : '';
  return (
    <div className="flex flex-col items-start gap-3">
      {opened ? null : needed === undefined ? (
        <Button
          disabled={waiting}
          aria-busy={waiting}
          onClick={() => {
            step(() => openRetained(vaultDevice, vault));
          }}
        >
          {t('vault.documents.openRetained')}
        </Button>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p>{t('vault.documents.retainedSecretLead')}</p>
          <TextField
            label={t('vault.kit.codeLabel')}
            {...recoveryCodeInput}
            value={secret}
            onChange={(event) => {
              setSecret(event.currentTarget.value);
            }}
          />
          <Button type="submit" disabled={waiting} aria-busy={waiting}>
            {t('vault.documents.retainedSecretSubmit')}
          </Button>
        </form>
      )}
      <p role="status" className={opened ? 'text-ok-ink' : 'text-ink'}>
        {message}
      </p>
    </div>
  );
}

/** The open vault's documents (spec 0005, R4): added, saved and deleted on this device. */
export function DocumentsSection({ vault }: { readonly vault: UnlockedVault }) {
  const { t } = useTranslation();
  const failureMessage = useFailureMessage();
  const queryClient = useQueryClient();
  const query = documentsQuery(vault);
  const documents = useQuery(query);
  const sharingOptions = sharingQuery(vault);
  const sharing = useQuery(sharingOptions);
  const [waiting, setWaiting] = useState(false);
  const [outcome, setOutcome] = useState<{ done: Done } | { failure: DocumentFailure }>();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const names = useNames();
  const [chosenView, setView] = useState<CountryView>(allDocuments);
  // The empty vault shows no shelves, so it files a new document under none of them.
  const view =
    documents.isSuccess && documents.data.opened.length === 0 ? allDocuments : chosenView;
  const [bringing, setBringing] = useState(false);
  const country = view === allDocuments || view === unfiledDocuments ? undefined : view;
  const show = (next: CountryView) => {
    setView(next);
    setBringing(false);
  };

  const change = (run: () => Promise<boolean>, done: Done, refresh: boolean) => {
    setOutcome(undefined);
    setWaiting(true);
    void (async () => {
      let changed: boolean;
      try {
        changed = await run();
        if (changed) setOutcome({ done });
      } catch (error) {
        // A failed step can follow one that stored, so the lists are read again either way.
        changed = true;
        setOutcome({ failure: documentFailure(error) });
      }
      if (refresh && changed) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: query.queryKey }),
          queryClient.invalidateQueries({ queryKey: sharingOptions.queryKey }),
        ]);
      }
      setWaiting(false);
      // The control that had focus may leave with its row, so focus moves to the result.
      statusRef.current?.focus();
    })();
  };

  /** Adds a document, filed under `into`; the empty vault shows no shelf, so it files none. */
  const add = (into: string | undefined) => {
    if (filePicking === undefined) return;
    const picker = filePicking;
    change(
      async () => {
        const [file] = await picker.pick();
        if (file === undefined) return false;
        await addDocument(passkeys, vault, file, t('vault.documents.fallbackName'), into);
        return true;
      },
      'added',
      true,
    );
  };

  const addControl = (into: string | undefined) =>
    filePicking === undefined ? (
      <p className="text-muted">{t('vault.documents.cannotPick')}</p>
    ) : (
      <Button
        disabled={waiting}
        aria-busy={waiting}
        onClick={() => {
          add(into);
        }}
      >
        {t('vault.documents.add')}
      </Button>
    );

  const message = waiting
    ? t('vault.documents.working')
    : outcome === undefined
      ? ''
      : 'done' in outcome
        ? t('vault.documents.done', { done: outcome.done })
        : failureMessage(outcome.failure);

  const opened = documents.data?.opened ?? [];
  const documentNames = namesOf(opened);
  const stale = opened.filter(
    ({ document, stale: old }) => old && document.ownerId === vault.accountId,
  );
  const unopened = vault.retained.length === 0 && opened.some(({ label }) => label === undefined);
  const shelves = countryShelves(opened, view);
  const shown = inView(opened, view);
  const countryGroups: readonly CountryOptionGroup[] = [
    { options: names.countryOptions(documents.data?.countries ?? []) },
  ];
  const file = (documentIds: readonly string[], code: string, filed: boolean, done: Done) => {
    change(
      async () => {
        await fileUnderCountry(passkeys, documentIds, code, filed);
        return true;
      },
      done,
      true,
    );
  };

  const move = () => {
    if (sharing.data === undefined) return;
    const current = sharing.data;
    change(
      async () => {
        await moveDocuments(passkeys, vault, current, stale);
        return true;
      },
      'moved',
      true,
    );
  };

  return (
    <section aria-labelledby="documents-title" className="flex w-full flex-col items-start gap-3">
      <h3 id="documents-title" className="text-title font-medium">
        {t('vault.documents.title')}
      </h3>
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={outcome !== undefined && 'done' in outcome ? 'text-ok-ink' : 'text-ink'}
      >
        {message}
      </p>
      {stale.length > 0 && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-ink">{t('vault.documents.stale', { count: stale.length })}</p>
          <Button disabled={waiting || !sharing.isSuccess} aria-busy={waiting} onClick={move}>
            {t('vault.documents.move')}
          </Button>
        </div>
      )}
      {unopened && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-ink">{t('vault.documents.unopened')}</p>
          <OpenRetained
            vault={vault}
            onOpened={() => {
              setOutcome({ done: 'opened' });
            }}
          />
        </div>
      )}
      {documents.isError && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-ink">{t('vault.documents.listFailure')}</p>
          <Button
            disabled={documents.isFetching}
            aria-busy={documents.isFetching}
            onClick={() => void documents.refetch()}
          >
            {t('vault.documents.retry')}
          </Button>
        </div>
      )}
      {documents.isSuccess && opened.length === 0 && (
        <div className="w-full">
          <EmptyState
            spot="chest"
            headingLevel={4}
            title={t('vault.documents.emptyTitle')}
            body={t('vault.documents.empty')}
            action={addControl(country)}
          />
        </div>
      )}
      {documents.isSuccess && opened.length > 0 && (
        <div className="grid w-full grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
          <CountryRail
            shelves={shelves}
            view={view}
            countryName={names.country}
            groups={countryGroups}
            onView={show}
          />
          <div className="flex min-w-0 flex-col items-start gap-3">
            <h4 className="font-medium">
              {country === undefined ? (
                t(
                  view === allDocuments
                    ? 'vault.documents.countries.allTitle'
                    : 'vault.documents.countries.unfiled',
                )
              ) : (
                <>
                  <FlagLead code={country} />
                  {names.country(country)}
                </>
              )}
            </h4>
            <p className="max-w-prose text-muted">
              {t(
                country === undefined
                  ? 'vault.documents.countries.lead'
                  : 'vault.documents.countries.countryLead',
              )}
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {addControl(country)}
              {country !== undefined && !bringing && (
                <button
                  type="button"
                  disabled={waiting}
                  className={textLinkClass}
                  onClick={() => {
                    setBringing(true);
                  }}
                >
                  {t('vault.documents.countries.bring')}
                </button>
              )}
            </div>
            {country !== undefined && bringing && (
              <BringFromVault
                candidates={documentsToBring(opened, country, vault.accountId).flatMap(
                  ({ document, label }) =>
                    label === undefined ? [] : [{ id: document.id, name: label.name }],
                )}
                disabled={waiting}
                onBring={(documentIds) => {
                  setBringing(false);
                  file(documentIds, country, true, 'brought');
                }}
                onCancel={() => {
                  setBringing(false);
                }}
              />
            )}
            {shown.length === 0 ? (
              <p className="text-muted">
                {t(
                  country === undefined
                    ? 'vault.documents.countries.emptyUnfiled'
                    : 'vault.documents.countries.emptyCountry',
                )}
              </p>
            ) : (
              <ul
                aria-label={t('vault.documents.title')}
                className="grid w-full gap-3 2xl:grid-cols-2"
              >
                {shown.map((opened) => (
                  <DocumentRow
                    key={opened.document.id}
                    opened={opened}
                    names={documentNames}
                    countryName={names.country}
                    countryGroups={countryGroups}
                    onCountry={(code, filed) => {
                      file([opened.document.id], code, filed, filed ? 'filed' : 'unfiled');
                    }}
                    own={opened.document.ownerId === vault.accountId}
                    disabled={waiting}
                    onSave={() => {
                      change(
                        async () => {
                          await saveDocument(passkeys, vault, opened);
                          return true;
                        },
                        'saved',
                        false,
                      );
                    }}
                    sharing={sharing}
                    onShare={(chosen, accepted) => {
                      if (sharing.data === undefined) return;
                      const current = sharing.data;
                      change(
                        async () => {
                          await shareDocument(passkeys, vault, current, opened, chosen, accepted);
                          return true;
                        },
                        'shared',
                        true,
                      );
                    }}
                    onConfirmState={() => {
                      if (sharing.data === undefined) return;
                      const { view } = sharing.data;
                      change(
                        async () => {
                          await confirmSharingState(passkeys, vault, view);
                          return true;
                        },
                        'confirmed',
                        true,
                      );
                    }}
                    onDelete={() => {
                      change(
                        async () => {
                          await deleteDocument(passkeys, opened.document.id);
                          return true;
                        },
                        'deleted',
                        true,
                      );
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Each opened document's name by ID, for the rolled-back sharing list. */
const namesOf = (opened: readonly OpenedDocument[]): ReadonlyMap<string, string> =>
  new Map(
    opened.flatMap(({ document, label }) =>
      label === undefined ? [] : [[document.id, label.name] as const],
    ),
  );

function DocumentRow({
  opened,
  names,
  own,
  disabled,
  sharing,
  countryName,
  countryGroups,
  onCountry,
  onSave,
  onShare,
  onConfirmState,
  onDelete,
}: {
  readonly opened: OpenedDocument;
  readonly names: ReadonlyMap<string, string>;
  readonly own: boolean;
  readonly disabled: boolean;
  readonly countryName: (code: string) => string;
  readonly countryGroups: readonly CountryOptionGroup[];
  readonly onCountry: (country: string, filed: boolean) => void;
  readonly sharing: UseQueryResult<Sharing>;
  readonly onSave: () => void;
  readonly onShare: (chosen: ReadonlySet<string>, accepted: ReadonlySet<string>) => void;
  readonly onConfirmState: () => void;
  readonly onDelete: () => void;
}) {
  const { document, label } = opened;
  const { t } = useTranslation();
  const when = useDateFormat();
  const size = useSize();
  const nameId = useId();
  const panelId = useId();
  const [sharingOpen, setSharingOpen] = useState(false);
  return (
    <li className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <p id={nameId} className="font-medium break-words">
        {label?.name ?? t('vault.documents.unnamed')}
      </p>
      <p className="text-small text-muted">
        {t('vault.documents.details', {
          size: size(document.size),
          created: when.format(new Date(document.createdAt)),
        })}
      </p>
      {own ? (
        document.sharedWith.length > 0 && (
          <p className="text-small text-muted">
            {t('vault.documents.sharedWith', { count: document.sharedWith.length })}
          </p>
        )
      ) : (
        <p className="text-small text-muted">{t('vault.documents.sharedWithYou')}</p>
      )}
      <DocumentCountryChips
        countries={document.countries}
        name={label?.name ?? t('vault.documents.unnamed')}
        editable={own}
        disabled={disabled}
        countryName={countryName}
        groups={countryGroups}
        onChange={onCountry}
      />
      <div className="flex flex-wrap gap-x-6">
        {label !== undefined && (
          <button
            type="button"
            disabled={disabled}
            aria-describedby={nameId}
            className={textLinkClass}
            onClick={onSave}
          >
            {t('vault.documents.save')}
          </button>
        )}
        {own && label !== undefined && (
          <button
            type="button"
            disabled={disabled}
            aria-describedby={nameId}
            aria-expanded={sharingOpen}
            aria-controls={sharingOpen ? panelId : undefined}
            className={textLinkClass}
            onClick={() => {
              setSharingOpen((open) => !open);
            }}
          >
            {t('vault.documents.share.open')}
          </button>
        )}
        {own && (
          <button
            type="button"
            disabled={disabled}
            aria-describedby={nameId}
            className={dangerLinkClass}
            onClick={onDelete}
          >
            {t('vault.documents.delete')}
          </button>
        )}
      </div>
      {sharingOpen && (
        <SharePanel
          id={panelId}
          opened={opened}
          name={label?.name ?? t('vault.documents.unnamed')}
          names={names}
          sharing={sharing}
          disabled={disabled}
          onShare={onShare}
          onConfirmState={onConfirmState}
          onClose={() => {
            setSharingOpen(false);
          }}
        />
      )}
    </li>
  );
}
