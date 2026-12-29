import { Button, ChoiceGroup, Icon, menuItemClass, PageHeader, type Choice } from '@arca/ui';
import { axes, type AxisName, type AxisValue } from '@arca/ui/theme/ids';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountDeletionSection, DeletionPendingNotice } from '../account-deletion.js';
import { lookIds, lookInUse, looks, type LookId } from '../appearance/looks.js';
import { appearance, useAppearance } from '../appearance/store.js';
import { DataExportSection } from '../data-export.js';
import { textLinkClass } from '../forms/text-link.js';
import { NotificationsSection } from '../notifications-section.js';
import { AiPanel } from '../settings/ai-panel.js';
import {
  sectionAxes,
  sectionIcons,
  settingsSearch,
  settingsSections,
  type AxisSection,
  type SettingsSection,
} from '../settings/sections.js';
import { useTourReady } from '../tour/guide.js';
import { useMediaQuery } from '../use-media-query.js';
import { seenTours } from '../tour/seen.js';
import { appTour, screenHints } from '../tour/tours.js';
import { useSession } from '../session.js';
import { SessionNotice } from '../session-problem.js';
import { useSignOut } from '../sign-out.js';

export const Route = createFileRoute('/settings')({
  validateSearch: settingsSearch,
  component: Settings,
  staticData: { title: 'settings.title' },
});

const swatchColors = ['bg-bg', 'bg-primary', 'bg-second'] as const;

/** The palette's own tokens, scoped to this element, so the preview follows mode and contrast. */
function Swatches({ theme }: { readonly theme: string }) {
  const { resolved } = useAppearance();
  return (
    <span
      aria-hidden="true"
      data-theme={theme}
      data-mode={resolved.mode}
      data-contrast={resolved.contrast}
      className="flex shrink-0 gap-1"
    >
      {swatchColors.map((color) => (
        <span key={color} className={`size-4 rounded-full ring-1 ring-line ${color}`} />
      ))}
    </span>
  );
}

/** No look matches: the group shows "Personalizado" and checks none. */
const customLook = 'custom';

/** A look's own colors, font and corners, scoped to this element, in the mode and contrast in use. */
function LookPreview({ look }: { readonly look: LookId }) {
  const { t } = useTranslation();
  const { resolved } = useAppearance();
  const { theme, font, corners } = looks[look];
  return (
    <span
      aria-hidden="true"
      data-theme={theme}
      data-mode={resolved.mode}
      data-contrast={resolved.contrast}
      data-font={font}
      data-corners={corners}
      className="flex shrink-0 items-center gap-2 rounded-control border border-line bg-bg px-2 py-1 text-ink"
    >
      <span className="font-display text-lead">{t('settings.appearance.font.sample')}</span>
      <span className="size-3 rounded-chip bg-primary" />
      <span className="size-3 rounded-chip bg-second" />
    </span>
  );
}

/** The three looks; the one in use is derived, so a change by hand shows "Personalizado". */
function LookPicker() {
  const { t } = useTranslation();
  const { resolved } = useAppearance();
  const inUse = lookInUse(resolved);
  return (
    <ChoiceGroup<LookId | typeof customLook>
      legend={t('settings.appearance.looks.legend')}
      description={t('settings.appearance.looks.description')}
      choices={lookIds.map((look) => ({
        value: look,
        label: t(`settings.appearance.looks.${look}`),
        preview: <LookPreview look={look} />,
      }))}
      value={inUse ?? customLook}
      onChange={(look) => {
        if (look !== customLook) appearance.applyLook(look);
      }}
      before={
        inUse === undefined ? (
          <p className="text-small font-medium">{t('settings.appearance.looks.custom')}</p>
        ) : undefined
      }
    />
  );
}

/** One category's appearance questions, with a reset for those questions only. */
function AxisPanel({ section }: { readonly section: AxisSection }) {
  const { t } = useTranslation();
  const { preferences, resolved } = useAppearance();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [cleared, setCleared] = useState(false);

  const label = (axis: AxisName, value: string) =>
    t(`settings.appearance.${axis}.${value}` as never);

  const previews: Partial<Record<AxisName, (value: string) => ReactNode>> = {
    theme: (value) => <Swatches theme={value} />,
    font: (value) => (
      <span aria-hidden="true" data-font={value} className="shrink-0 font-display text-lead">
        {t('settings.appearance.font.sample')}
      </span>
    ),
  };

  const descriptions: Partial<Record<AxisName, string>> = {
    dockEdge: t('settings.appearance.dockEdge.description'),
    navCollapse: t('settings.appearance.navCollapse.description'),
    navAutoHide: t('settings.appearance.navAutoHide.description'),
    homeStyle: t('settings.appearance.homeStyle.description'),
  };

  function group<A extends AxisName>(axis: A, values: readonly AxisValue<A>[]) {
    const fallback = axes[axis].default;
    const preview = previews[axis];
    const choices: Choice<AxisValue<A>>[] = values.map((value) => ({
      value,
      label: label(axis, value),
      ...(value === fallback ? { tag: t('settings.appearance.defaultTag') } : {}),
      ...(preview === undefined ? {} : { preview: preview(value) }),
    }));
    const choose = (answer: AxisValue<A>) => {
      setCleared(false);
      appearance.set(axis, answer);
    };
    const description =
      axis === 'motion' && reducedMotion
        ? t('settings.appearance.motion.reduced')
        : descriptions[axis];
    return (
      <ChoiceGroup<AxisValue<A>>
        key={axis}
        legend={t(`settings.appearance.${axis}.legend`)}
        {...(description === undefined ? {} : { description })}
        choices={choices}
        // The default is checked until a choice is stored. Picking it then reports no change, so
        // a repick stores it too.
        value={preferences[axis] ?? fallback}
        onChange={choose}
        onRepick={choose}
      />
    );
  }

  const floatingDock =
    resolved.navNarrow === 'floating-dock' || resolved.navWide === 'floating-dock';
  // The menu panel has nothing to collapse, so the size question waits for another layout.
  const onlyMenu = resolved.navNarrow === 'menu' && resolved.navWide === 'menu';
  const applies = (axis: AxisName) =>
    (axis !== 'dockEdge' || floatingDock) && (axis !== 'navCollapse' || !onlyMenu);
  const shown: readonly AxisName[] = sectionAxes[section];
  return (
    <>
      {section === 'appearance' && <LookPicker />}
      {shown.filter(applies).map((axis) => group(axis, axes[axis].values))}
      <div className="flex flex-col items-start gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            appearance.clear(...shown);
            // Empty the live region first, so a second click is announced again.
            setCleared(false);
            window.setTimeout(() => {
              setCleared(true);
            }, 100);
          }}
        >
          {t('settings.appearance.clearSection')}
        </Button>
        <p role="status" className="text-small text-muted">
          {cleared ? t('settings.appearance.cleared') : ''}
        </p>
      </div>
    </>
  );
}

const accountPages = [
  { to: '/devices', label: 'devices.title' },
  { to: '/invites', label: 'invites.title' },
  { to: '/recovery-kit', label: 'recoveryKit.title' },
] as const;

/**
 * The account's other screens, which the menu does not list. While a recovery waits, the server
 * answers only the devices screen, where it is cancelled.
 */
function AccountLinks({ recoveryPending }: { readonly recoveryPending: boolean }) {
  const { t } = useTranslation();
  const pages = recoveryPending ? accountPages.slice(0, 1) : accountPages;
  return (
    <nav aria-label={t('settings.accountPages')}>
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {pages.map(({ to, label }) => (
          <li key={to}>
            <Link to={to} className={textLinkClass}>
              {t(label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The account's own settings; a signed-out visitor is asked to sign in. */
function AccountPanel() {
  const { t } = useTranslation();
  const session = useSession();
  const signOut = useSignOut();
  const deletionDueAt = session.data?.deletionDueAt;
  return (
    <>
      {session.problem !== undefined && (
        <SessionNotice session={session} signIn={t('settings.sections.signIn')} headingLevel={4} />
      )}
      {session.data !== undefined && (
        <div className="flex flex-col items-start gap-3">
          <p className="break-words">{t('session.signedIn', { email: session.data.email })}</p>
          <Button
            variant="secondary"
            disabled={signOut.busy}
            aria-busy={signOut.busy}
            onClick={() => {
              signOut.leave();
            }}
          >
            <Icon name="signOut" size={18} />
            {signOut.label}
          </Button>
        </div>
      )}
      {typeof deletionDueAt === 'string' && <DeletionPendingNotice dueAt={deletionDueAt} />}
      {session.data !== undefined && deletionDueAt === null && (
        <AccountLinks recoveryPending={session.data.recoveryPending} />
      )}
      <NotificationsSection />
      <DataExportSection />
      <AccountDeletionSection />
    </>
  );
}

/** The way to the activation screen, for an admin only (spec 0007, R7). */
function KnowledgePanel() {
  const { t } = useTranslation();
  return (
    <Link to="/knowledge" className={`${textLinkClass} self-start`}>
      {t('knowledge.settings.open')}
    </Link>
  );
}

/** Shows the first-run tour again, or the screens' hints (#123). */
function HelpPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [hintsBack, setHintsBack] = useState(false);
  const ready = useTourReady();
  if (!ready) return <p>{t('settings.help.unavailable')}</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        onClick={() => {
          seenTours.forget(appTour.id);
          void navigate({ to: appTour.path });
        }}
      >
        {t('settings.help.replayTour')}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          seenTours.forget(...screenHints.map((hint) => hint.id));
          setHintsBack(true);
        }}
      >
        {t('settings.help.replayHints')}
      </Button>
      <p role="status" className="text-small text-muted">
        {hintsBack ? t('settings.help.hintsBack') : ''}
      </p>
    </div>
  );
}

type IntroKey =
  | 'settings.appearance.intro'
  | 'knowledge.settings.intro'
  | 'settings.ai.intro'
  | 'settings.help.intro';

/** What each category shows under its heading; the admins' category only to an admin. */
interface PanelEntry {
  readonly intro?: IntroKey;
  readonly Panel: () => ReactNode;
  readonly adminOnly?: true;
}

const axisPanels = Object.fromEntries(
  (Object.keys(sectionAxes) as AxisSection[]).map((section) => [
    section,
    { intro: 'settings.appearance.intro', Panel: () => <AxisPanel section={section} /> },
  ]),
) as Record<AxisSection, PanelEntry>;

const panels: Record<SettingsSection, PanelEntry> = {
  ...axisPanels,
  account: { Panel: AccountPanel },
  knowledge: { intro: 'knowledge.settings.intro', Panel: KnowledgePanel, adminOnly: true },
  ai: { intro: 'settings.ai.intro', Panel: AiPanel, adminOnly: true },
  help: { intro: 'settings.help.intro', Panel: HelpPanel },
};

/** Settings in categories: a side menu on wide screens, a row of buttons on top on phones. */
function Settings() {
  const { t } = useTranslation();
  const { section: asked } = Route.useSearch();
  const session = useSession();
  const visible = settingsSections.filter(
    (section) => panels[section].adminOnly !== true || session.data?.admin === true,
  );
  const current = asked !== undefined && visible.includes(asked) ? asked : settingsSections[0];
  const { intro, Panel } = panels[current];
  const sectionLabel = (section: SettingsSection) => t(`settings.sections.${section}`);
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-6">
      <PageHeader titleId={titleId} title={t('settings.title')} lead={t('settings.lead')} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
        <nav aria-label={t('settings.sections.label')}>
          <ul className="flex flex-wrap gap-2 lg:sticky lg:top-4 lg:flex-col lg:gap-1">
            {visible.map((section) => (
              <li key={section} className="max-w-full">
                <Link
                  to="/settings"
                  search={{ section }}
                  replace
                  resetScroll={false}
                  activeOptions={{ exact: true, includeSearch: true }}
                  aria-current={section === current ? 'page' : undefined}
                  data-current={section === current || undefined}
                  className={`${menuItemClass} max-lg:whitespace-normal`}
                >
                  <Icon name={sectionIcons[section]} />
                  {sectionLabel(section)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <section
          key={current}
          aria-labelledby="settings-section-title"
          className="flex min-w-0 flex-col gap-6"
        >
          <div className="flex flex-col gap-1">
            <h3 id="settings-section-title" className="text-title font-medium">
              {sectionLabel(current)}
            </h3>
            {intro !== undefined && <p className="text-muted">{t(intro)}</p>}
          </div>
          <Panel />
        </section>
      </div>
    </section>
  );
}
