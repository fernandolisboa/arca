import { createI18n, resources } from '@arca/i18n';
import {
  comparisonCatalog,
  createRuleTexts,
  departureChecklists,
  occupationCodes,
  pinnedCountries,
  recognitionTracks,
  shippedRuleTexts,
  studyFieldCodes,
  versionCasesHash,
} from '@arca/knowledge';
import { useRuntimeConfig } from 'nitro/runtime-config';
import { auditLog } from '../audit/log.js';
import { createErasure, type Erasure } from '../account/erasure.js';
import { createRetention, type Retention } from '../account/retention.js';
import {
  databaseTargetFrom,
  readAuditDatabasePassword,
  readAiKeyEncryptionKey,
  readAnthropicApiKey,
  readApiSecrets,
  readAuthOrigin,
  readAuthSecrets,
  readDeploymentEnvironment,
  readEngineCommit,
  readJobsDatabasePassword,
  readOfflineRuleCheck,
  readOwnOrigin,
  readRateLimitKey,
  readScriptedReport,
  readVapidPrivateKey,
} from '../config.js';
import { aiKeyCipher } from '../ai/key-cipher.js';
import { aiSettingsReader } from '../ai/settings.js';
import { todayInSaoPaulo } from '../calendar.js';
import { roleDatabase } from '../database.js';
import { emailRouteFor, emailSenderFor } from '../email/environment.js';
import { createNotices } from '../email/notices.js';
import { pageFetcherFor } from '../knowledge/pages/environment.js';
import { adminRole } from '../knowledge/admins.js';
import { createKnowledgeDecisions } from '../knowledge/decisions.js';
import { officialDomainsView } from '../knowledge/official-domains.js';
import { ownerList } from '../knowledge/owner-list.js';
import { postgresRuleStore, sha256 } from '../knowledge/rule-store.js';
import { createReportWriter, type ReportWriter, writerRoute } from '../report/family-reports.js';
import { createRuleRequests } from '../report/rule-requests.js';
import { knownCodes } from '../case/proposals.js';
import { accountNotice } from '../auth/account-notices.js';
import { accounts } from '../auth/auth.js';
import { correctionRequestLimits } from '../auth/limits.js';
import { rateLimiter } from '../auth/rate-limit.js';
import { strategistFor } from '../report/environment.js';
import { updateModelsFor } from '../knowledge/update/environment.js';
import { type RuleUpdateStep, createRuleUpdate } from '../knowledge/update/run.js';
import { postgresUpdateStore } from '../knowledge/update/store.js';
import { createCorrectionContents } from '../knowledge/correction-contents.js';
import { createDelivery, deliverNow, type Delivery } from '../notification/delivery.js';
import { createNotifier } from '../notification/notifier.js';
import { vapidPushSender } from '../notification/push.js';
import { configuredVapidKeys } from '../notification/vapid.js';
import { stdoutLogger } from '../logger.js';
import { createDocuments } from '../vault/documents.js';
import { unconnectedObjectStorage } from '../storage/object-storage.js';
import { objectStorageFor } from '../storage/storage-environment.js';
import { reportError, startMonitoring } from '../monitoring.js';
import { StrategistError } from '../report/strategist.js';
import type { StepTelemetry } from './step-error.js';

/** What workflow steps run with: each pool built once per instance, on first use. */
const stepLogger = stdoutLogger();

/**
 * The server module starts Sentry when the instance loads it; a failing step starts it too, with
 * tracing off, in case the step runs where the server module has not loaded.
 */
export const stepTelemetry: StepTelemetry = {
  logger: stepLogger,
  report: async (error, errorCode) => {
    startMonitoring({
      environment: readDeploymentEnvironment(),
      origin: readOwnOrigin(),
      traced: false,
    });
    await reportError(error, errorCode);
  },
};

const target = () => databaseTargetFrom(useRuntimeConfig()['database']);
let jobs: ReturnType<typeof roleDatabase> | undefined;
let api: ReturnType<typeof roleDatabase> | undefined;
let auth: ReturnType<typeof roleDatabase> | undefined;
let audit: ReturnType<typeof roleDatabase> | undefined;

export function jobsDatabase() {
  jobs ??= roleDatabase('app_jobs', target(), readJobsDatabasePassword(), stepLogger);
  return jobs.db;
}

/**
 * The app_api pool, which a family report's step reads and writes the case with, under the
 * requesting account's identity, as the API would (#564).
 */
function apiDatabase() {
  api ??= roleDatabase('app_api', target(), readApiSecrets().databasePassword, stepLogger);
  return api.db;
}

function authDatabase() {
  auth ??= roleDatabase('app_auth', target(), readAuthSecrets().databasePassword, stepLogger);
  return auth.db;
}

function auditDatabase() {
  audit ??= roleDatabase('app_audit', target(), readAuditDatabasePassword(), stepLogger);
  return audit.db;
}

/** Built once per instance; a failed build is retried by the next step attempt, not cached. */
function once<T>(build: () => Promise<T>): () => Promise<T> {
  let built: Promise<T> | undefined;
  return () => {
    built ??= build();
    built.catch(() => {
      built = undefined;
    });
    return built;
  };
}

const notices = once(async () => {
  const environment = readDeploymentEnvironment();
  const email = emailSenderFor(emailRouteFor(environment), environment, authDatabase);
  return createNotices({ email, i18n: await createI18n(), origin: readAuthOrigin() });
});

/** Where no store is connected, erasing any object fails. */
const jobStorage = () =>
  objectStorageFor(readDeploymentEnvironment())?.storage ?? unconnectedObjectStorage;

/** The documents on the app_jobs pool, which erase and expire but never file a document. */
const jobDocuments = () =>
  createDocuments({
    db: jobsDatabase(),
    storage: jobStorage(),
    audit: auditLog(auditDatabase()),
    countries: [],
  });

/** Correction request contents on the app_jobs pool. */
const jobCorrections = () =>
  createCorrectionContents({ db: jobsDatabase(), storage: jobStorage() });

export const erasureSteps = once(async (): Promise<Erasure> =>
  createErasure({
    authDb: authDatabase(),
    jobsDb: jobsDatabase(),
    audit: auditLog(auditDatabase()),
    notices: await notices(),
    documents: jobDocuments(),
    corrections: jobCorrections(),
  }),
);

/** Push goes out only where the environment has its VAPID key pair. */
function pushSender() {
  const keys = configuredVapidKeys(
    readDeploymentEnvironment(),
    readVapidPrivateKey(),
    stepTelemetry.logger,
  );
  return keys === undefined ? {} : { push: vapidPushSender({ keys, contact: readAuthOrigin() }) };
}

export const deliverySteps = once(async (): Promise<Delivery> =>
  createDelivery({
    jobsDb: jobsDatabase(),
    authDb: authDatabase(),
    notices: await notices(),
    logger: stepTelemetry.logger,
    ...pushSender(),
  }),
);

/**
 * The inactivity warning is delivered in the job's own step, before the account is marked, so no
 * account is marked, and later erased, without its warning sent (spec 0004, R10).
 */
export const retentionSteps = once(async (): Promise<Retention> => {
  const delivery = await deliverySteps();
  return createRetention({
    authDb: authDatabase(),
    jobsDb: jobsDatabase(),
    audit: auditLog(auditDatabase()),
    documents: jobDocuments(),
    corrections: jobCorrections(),
    notifier: createNotifier({
      db: jobsDatabase(),
      startDelivery: (accountId, messageId) =>
        deliverNow(delivery, accountId, messageId, stepTelemetry.logger),
    }),
  });
});

/**
 * Update requests (ADR-0031) on the app_jobs pool, which reads public rule data and the AI
 * settings and inserts each stage, the end and the validator's answers: no account, no case data.
 */
export const updateSteps = once((): Promise<RuleUpdateStep> => {
  const environment = readDeploymentEnvironment();
  const models = updateModelsFor(environment, settingsReader());
  const rules = postgresRuleStore(jobsDatabase, stepLogger);
  return Promise.resolve(
    createRuleUpdate({
      store: postgresUpdateStore(jobsDatabase),
      rows: rules.rows,
      reading: rules.reading,
      fetcher: pageFetcherFor(environment, readOfflineRuleCheck()),
      researcher: models.researcher,
      validator: models.validator,
      model: models.model,
      today: () => todayInSaoPaulo(),
      logger: stepLogger,
      now: () => performance.now(),
    }),
  );
});

/** The AI settings' reads on the app_jobs pool: provider keys and stage choices. */
function settingsReader() {
  const environment = readDeploymentEnvironment();
  const encryptionKey = readAiKeyEncryptionKey();
  const anthropicKey = readAnthropicApiKey();
  return aiSettingsReader({
    db: jobsDatabase,
    environment,
    ...(encryptionKey === undefined ? {} : { cipher: aiKeyCipher(encryptionKey) }),
    environmentKeys: anthropicKey === undefined ? {} : { anthropic: anthropicKey },
  });
}

/** The occupations' labels in the report's language, the only locale there is. */
const occupationLabels: Readonly<Record<string, string>> =
  resources['pt-BR'].translation.occupations;

/**
 * Family reports (#564): whose request it is on the app_jobs pool, then the case, the rules and
 * the decisions on the app_api pool under the requester's identity, never a role that bypasses
 * row-level security. A deployment with no strategist fails each request as unavailable.
 */
export const reportSteps = once((): Promise<ReportWriter> => {
  const environment = readDeploymentEnvironment();
  const settings = settingsReader();
  const anthropicKey = async () => {
    const resolved = await settings.key('anthropic');
    return resolved.state === 'set' || resolved.state === 'environment' ? resolved.key : undefined;
  };
  const strategist = strategistFor(
    environment,
    anthropicKey,
    () => settings.stage('report'),
    readScriptedReport(),
  ) ?? { write: () => Promise.reject(new StrategistError('unavailable')) };
  const rules = postgresRuleStore(apiDatabase, stepLogger);
  const audit = auditLog(auditDatabase());
  const decisions = createKnowledgeDecisions({
    db: apiDatabase(),
    // A report only reads which versions are active; it never decides one.
    stepUp: { spend: () => Promise.reject(new Error('A report step decides nothing')) },
    audit,
    catalog: async () => (await rules.engine()).catalog,
    casesHash: async (contentHash) => versionCasesHash(await rules.data(), contentHash),
    comparisons: comparisonCatalog,
    officialDomains: async () => officialDomainsView(await rules.rows(), rules.reading),
    role: adminRole(apiDatabase, ownerList[environment]),
    origin: readAuthOrigin(),
    logger: stepLogger,
  });
  // Built on first use, so a missing key or delivery setting refuses a filing, never a report.
  let limiter: ReturnType<typeof rateLimiter> | undefined;
  const ruleRequests = createRuleRequests({
    db: apiDatabase,
    identities: async (routeId) => (await rules.engine()).catalog.identities(routeId),
    states: () => decisions.states(),
    confirmed: (accountId) => accounts.isConfirmed(authDatabase(), accountId),
    allowed: async (accountId) => {
      limiter ??= rateLimiter({ db: authDatabase(), key: readRateLimitKey() });
      return (await limiter.hit(correctionRequestLimits.file, accountId)).allowed;
    },
    audit,
    // On app_jobs, as retention notifies, so the step opens app_api only as the report's author.
    notify: async (accountId, kind) =>
      accountNotice<'update_requested'>({
        notifier: createNotifier({
          db: jobsDatabase(),
          startDelivery: async (recipient, messageId) =>
            deliverNow(await deliverySteps(), recipient, messageId, stepTelemetry.logger),
        }),
        logger: stepLogger,
        label: 'CorrectionRequestNotice',
      })(accountId, kind),
    ownerList: ownerList[environment],
    logger: stepLogger,
    route: writerRoute,
  });
  return Promise.resolve(
    createReportWriter({
      db: apiDatabase,
      jobsDb: jobsDatabase,
      audit,
      evaluation: {
        rules: rules.engine,
        states: () => decisions.states(),
        today: () => todayInSaoPaulo(),
        engineCommit: readEngineCommit(),
        texts: createRuleTexts(shippedRuleTexts, sha256),
      },
      strategist,
      occupationLabel: (code) => occupationLabels[code],
      recognitionTracks,
      departureCountries: departureChecklists.map(({ country }) => country),
      ruleRequests,
      logger: stepLogger,
      now: () => performance.now(),
      known: knownCodes(pinnedCountries, occupationCodes, studyFieldCodes),
    }),
  );
});
