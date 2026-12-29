import { Button, Icon, buttonClass } from '@arca/ui';
import type { AxisValue } from '@arca/ui/theme/ids';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useId, useState, type ComponentType, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  caseQuery,
  caseQuestionsQuery,
  familyBriefQuery,
  healthQuery,
  recoveryKitQuery,
} from '../api.js';
import { DeletionPendingNotice } from '../account-deletion.js';
import { useAppearance } from '../appearance/store.js';
import { textLinkClass } from '../forms/text-link.js';
import { VaultCard } from '../home/area-cards.js';
import { DashboardHome } from '../home/dashboard.js';
import type { HomeProps } from '../home/home-props.js';
import { HeroGreeting, LogbookHero, LogbookHome, Shortcuts } from '../home/logbook.js';
import { heroTitle } from '../home/parts.js';
import { homeClock, useGreeting } from '../home/greeting.js';
import { MapHome } from '../home/map.js';
import { homeSummary } from '../home/summary.js';
import { useDateFormat } from '../use-date-format.js';
import { useSession } from '../session.js';
import { SessionNotice } from '../session-problem.js';
import { LoadingBlocks } from '../page.js';

export const Route = createFileRoute('/')({
  component: Home,
  staticData: { title: 'shell.areas.home' },
});

const column = 'mx-auto flex w-full max-w-[1120px] flex-col gap-6 sm:gap-8';
const noticeLink = `${textLinkClass} text-warn-ink decoration-warn-ink`;

/** The layout of each home style (ADR-0047) over the same summary. */
const homeStyles = {
  logbook: LogbookHome,
  map: MapHome,
  dashboard: DashboardHome,
} as const satisfies Record<AxisValue<'homeStyle'>, ComponentType<HomeProps>>;

/** The home (spec 0006, Home): where the case stands, then the way into each area. */
function Home() {
  const { t } = useTranslation();
  const session = useSession();
  if (session.problem === 'signed-out') return <SignedOut />;
  if (session.problem !== undefined) {
    return (
      <div className={column}>
        <SessionNotice session={session} signIn={t('home.signedOut')} headingLevel={2} />
        <Footer email={undefined} />
      </div>
    );
  }
  if (session.data === undefined) {
    return (
      <div className={column}>
        <LoadingBlocks />
      </div>
    );
  }
  const { data } = session;
  if (data.deletionDueAt !== null || data.recoveryPending) {
    return (
      <div className={column}>
        <p>{t('session.signedIn', { email: data.email })}</p>
        {data.recoveryPending && <RecoveryPendingNotice />}
        {data.deletionDueAt !== null && <DeletionPendingNotice dueAt={data.deletionDueAt} />}
      </div>
    );
  }
  return (
    <div className={column}>
      {data.pendingPasskeyUntil !== null && (
        <PendingPasskeyNotice activeFrom={data.pendingPasskeyUntil} />
      )}
      <KitNotice />
      {data.confirmed ? <Overview admin={data.admin} /> : <Unconfirmed />}
      <Footer email={data.email} />
    </div>
  );
}

function SignedOut() {
  const { t } = useTranslation();
  const titleId = useId();
  const [{ night }] = useState(() => homeClock(new Date()));
  return (
    <div className={column}>
      <LogbookHero titleId={titleId} night={night}>
        <h2 id={titleId} className={heroTitle}>
          {t('app.description')}
        </h2>
        <p className="text-lead text-muted">{t('home.signedOut')}</p>
        <Link to="/sign-in" className={`${buttonClass('primary')} mt-3 self-start`}>
          {t('session.signIn')}
          <Icon name="next" size={18} />
        </Link>
      </LogbookHero>
      <Footer email={undefined} />
    </div>
  );
}

function Unconfirmed() {
  const { t } = useTranslation();
  const titleId = useId();
  const greeting = useGreeting(undefined);
  return (
    <>
      <LogbookHero titleId={titleId} night={greeting.night}>
        <HeroGreeting id={titleId} greeting={greeting} />
        <p className="text-warn-ink">{t('session.unconfirmed')}</p>
      </LogbookHero>
      <Shortcuts>
        <VaultCard />
      </Shortcuts>
    </>
  );
}

/**
 * The signed-in, confirmed home: the case, its questions and the family brief, read once and
 * summed up for whichever home style the person chose.
 */
function Overview({ admin }: { readonly admin: boolean }) {
  const { resolved } = useAppearance();
  const familyCase = useQuery(caseQuery);
  const view = familyCase.data?.case;
  const inCase = view !== undefined && view !== null;
  const questions = useQuery({ ...caseQuestionsQuery, enabled: inCase });
  const brief = useQuery({ ...familyBriefQuery, enabled: inCase });
  const saved = brief.data?.brief;
  // Until the brief is read, the stage would guess; a failed read counts as none saved.
  const briefKnown = !inCase || saved !== undefined || brief.isError;
  const Layout = homeStyles[resolved.homeStyle];
  return (
    <Layout
      name={view?.people.find((person) => person.id === view.me)?.displayName}
      view={view}
      summary={
        view === undefined || !briefKnown
          ? undefined
          : homeSummary(view, questions.data, saved !== undefined && saved !== null)
      }
      briefUpdatedAt={saved?.updatedAt}
      admin={admin}
    />
  );
}

/** Who is signed in, devices and the service status sit at the foot, out of the case's way. */
function Footer({ email }: { readonly email: string | undefined }) {
  const { t } = useTranslation();
  return (
    <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5 text-small">
      {email !== undefined && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <p className="text-muted">{t('session.signedIn', { email })}</p>
          <Link to="/devices" className={textLinkClass}>
            {t('session.devices')}
          </Link>
        </div>
      )}
      <section aria-labelledby="health-title" className="flex flex-wrap items-center gap-3">
        <h2 id="health-title" className="sr-only">
          {t('health.title')}
        </h2>
        <HealthStatus />
      </section>
    </footer>
  );
}

function HealthStatus() {
  const { t } = useTranslation();
  const health = useQuery(healthQuery);
  // One live region whose text changes, so screen readers announce each new state.
  const [message, tone, dot] = health.isPending
    ? [t('health.checking'), 'text-muted', 'bg-second']
    : health.isError
      ? [t('health.unreachable'), 'text-danger-ink', 'bg-danger-ink']
      : health.data.status === 'ok'
        ? [t('health.status', { status: health.data.status }), 'text-ok-ink', 'bg-ok-ink']
        : [t('health.status', { status: health.data.status }), 'text-warn-ink', 'bg-warn-ink'];
  return (
    <>
      <p role="status" className={`flex items-center gap-2 ${tone}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
        {message}
      </p>
      {health.isError && (
        <Button
          variant="secondary"
          disabled={health.isFetching}
          aria-busy={health.isFetching}
          onClick={() => void health.refetch()}
        >
          {t('health.retry')}
        </Button>
      )}
    </>
  );
}

/** A warning strip across the top of the home, in the warn colors. */
function Notice({ text, children }: { readonly text: string; readonly children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex items-start gap-4 rounded-card border border-line bg-warn-bg px-4 pt-3 pb-0.5 text-warn-ink sm:items-center sm:py-2"
    >
      <Icon name="alert" size={18} />
      {/* On a phone the link drops under the text, and its tap height pads the foot. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <p id={titleId} className="min-w-0 flex-[1_1_16rem] font-medium">
          {text}
        </p>
        {children}
      </div>
    </section>
  );
}

/** Until the recovery kit is saved, losing every passkey would lock the account (spec 0003, R6). */
function KitNotice() {
  const { t } = useTranslation();
  const kit = useQuery(recoveryKitQuery);
  if (!kit.isSuccess || kit.data.status === 'saved') return null;
  return (
    <Notice text={t('session.kitPending')}>
      <Link to="/recovery-kit" className={noticeLink}>
        {t('session.kitLink')}
      </Link>
    </Notice>
  );
}

/**
 * While a recovery passkey waits, every session of the account can only show this and cancel
 * the recovery from the device list (spec 0003, R6).
 */
function RecoveryPendingNotice() {
  const { t } = useTranslation();
  return (
    <Notice text={t('session.recoveryPending')}>
      <Link to="/devices" className={noticeLink}>
        {t('session.recoveryLink')}
      </Link>
    </Notice>
  );
}

/** Every session of the account sees a passkey added while it waits (spec 0003, R4). */
function PendingPasskeyNotice({ activeFrom }: { readonly activeFrom: string }) {
  const { t } = useTranslation();
  const when = useDateFormat();
  return (
    <Notice text={t('session.pendingPasskey', { activeFrom: when.format(new Date(activeFrom)) })}>
      <Link to="/devices" className={noticeLink}>
        {t('session.pendingLink')}
      </Link>
    </Notice>
  );
}
