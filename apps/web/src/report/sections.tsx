import type { FlaggedRouteUpdate, ReportDocument } from '@arca/api-contract/client';
import { Disclosure, StatusChip, cardClass } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { Fragment, type ReactNode } from 'react';
import { FlagLead } from '../country-flag.js';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { stagesOf } from '../plan/moves.js';
import { rangeForm } from '../results/amount.js';
import { Sources, amountText, totalsText } from '../results/route-detail.js';
import { statusTones } from '../results/status-tone.js';
import {
  type ReportArgument,
  type ReportMove,
  type Strategy,
  checklistLinks,
  concernsOn,
  eligibleMoves,
  flaggedRoutes,
  peopleMoved,
  recommendedOf,
  strategiesInOrder,
} from './shape.js';

/**
 * Every section renders only from the stored document. The model's texts stay plain text, never
 * markup, and an argument with no basis is labelled as Arca's own reading.
 */
export interface ReportScope {
  readonly document: ReportDocument;
  readonly words: KnowledgeWords;
  /** Null for a reader who is not the author: next steps are text, with no actions. */
  readonly actions: ReportActions | null;
}

export interface ReportActions {
  /** The control that puts a strategy in the family plan. */
  readonly adopt: (strategy: Strategy) => ReactNode;
  /** Whether the viewer may ask for research of a new route. */
  readonly admin: boolean;
  /** What the report did about each flagged route's update, and how that request stands. */
  readonly ruleUpdates: readonly FlaggedRouteUpdate[];
}

export const sectionIds = {
  understood: 'report-understood',
  strategies: 'report-strategies',
  recommended: 'report-recommended',
  setAside: 'report-set-aside',
  leads: 'report-leads',
  next: 'report-next',
  compare: 'report-compare',
  people: 'report-people',
} as const;

const newRoutesSection = 'new-routes';

function moveKey(move: ReportMove): string {
  return `${move.result.routeId}:${move.result.principalId}`;
}

export function nameOf(document: ReportDocument, words: KnowledgeWords) {
  const names = new Map(document.people.map(({ id, name }) => [id, name]));
  return (id: string) => names.get(id) ?? words.t('results.someone');
}

export function SectionTitle({
  id,
  title,
  lead,
}: {
  readonly id?: string;
  readonly title: string;
  readonly lead?: string;
}) {
  return (
    <header className="flex flex-col gap-1">
      <h3 id={id} className="font-display text-lead">
        {title}
      </h3>
      {lead !== undefined && <p className="text-small text-muted">{lead}</p>}
    </header>
  );
}

export function ModelNotice({ words }: { readonly words: KnowledgeWords }) {
  return (
    <p role="note" className="rounded-card bg-soft p-3 text-small text-muted">
      {words.t('reports.notice')}
    </p>
  );
}

/** The notice at the top of a report that holds a rule concern, naming each flagged route. */
export function ConcernNotice({ scope }: { readonly scope: ReportScope }) {
  const { document, words } = scope;
  const flagged = flaggedRoutes(document);
  if (flagged.length === 0) return null;
  return (
    <div role="note" className="flex flex-col gap-1 rounded-card bg-warn-bg p-3 text-warn-ink">
      <p className="font-medium">{words.t('reports.concern.top')}</p>
      <p className="text-small break-words">
        {words.t('reports.concern.topRoutes', {
          routes: words.list(
            flagged.map(({ route }) => route?.title ?? words.t('reports.noVersion')),
          ),
        })}
      </p>
    </div>
  );
}

/**
 * Beside a flagged route: the notice, the item Arca pointed at and its reason, labelled as Arca's
 * unconfirmed reading. `compact` shows only a chip, for dense lists and tables.
 */
export function RouteConcerns({
  routeId,
  scope,
  compact = false,
}: {
  readonly routeId: string;
  readonly scope: ReportScope;
  readonly compact?: boolean;
}) {
  const { document, words } = scope;
  const { t } = words;
  const concerns = concernsOn(document, routeId);
  if (concerns.length === 0) return null;
  if (compact) {
    return (
      <span className="self-start">
        <StatusChip tone="warn" label={t('reports.concern.chip')} />
      </span>
    );
  }
  return (
    <div
      role="note"
      className="flex flex-col gap-1 rounded-card bg-warn-bg p-3 text-small text-warn-ink break-inside-avoid"
    >
      <p className="font-medium">{t('reports.concern.route')}</p>
      {concerns.map(({ item, reason }, index) => (
        <div key={index} className="flex flex-col gap-0.5">
          {item !== null && (
            <p className="break-words">{t('reports.concern.item', { title: item.title })}</p>
          )}
          <p className="break-words">
            <span className="italic">{t('reports.concern.reason')}</span> {reason}
          </p>
        </div>
      ))}
      <ConcernUpdate
        update={scope.actions?.ruleUpdates.find((each) => each.routeId === routeId)}
        words={words}
      />
    </div>
  );
}

/** Where the flagged route's update stands, for the report's author only; hidden in print. */
function ConcernUpdate({
  update,
  words,
}: {
  readonly update: FlaggedRouteUpdate | undefined;
  readonly words: KnowledgeWords;
}) {
  if (update === undefined) return null;
  const { t } = words;
  const asked = update.outcome === 'filed' || update.outcome === 'linked';
  return (
    <p className="font-medium break-words print:hidden">
      {update.state === 'updated' || (asked && update.state !== null)
        ? t('reports.concern.request', { state: update.state })
        : t('reports.concern.outcome', { outcome: update.outcome })}
    </p>
  );
}

export function StatusOf({
  status,
  words,
}: {
  readonly status: ReportMove['result']['status'];
  readonly words: KnowledgeWords;
}) {
  return <StatusChip tone={statusTones[status]} label={words.t('results.status', { status })} />;
}

export function TotalText({
  totals,
  words,
}: {
  readonly totals: Strategy['totals'];
  readonly words: KnowledgeWords;
}) {
  return <>{totalsText(totals, words) ?? words.t('reports.noCosts')}</>;
}

export function RouteName({
  route,
  words,
}: {
  readonly route: ReportMove['result']['route'];
  readonly words: KnowledgeWords;
}) {
  if (route === null) return <>{words.t('reports.noVersion')}</>;
  return (
    <>
      <FlagLead code={route.country} />
      {route.title}
    </>
  );
}

export function whoLine(move: ReportMove, name: (id: string) => string, words: KnowledgeWords) {
  const principal = name(move.result.principalId);
  const namesOf = (fits: readonly string[]) =>
    move.dependents.filter(({ fit }) => fits.includes(fit)).map(({ personId }) => name(personId));
  const taken = namesOf(['covered']);
  const maybe = namesOf(['possible', 'unknown']);
  const line =
    taken.length === 0
      ? words.t('reports.goesAlone', { name: principal })
      : words.t('reports.takes', { name: principal, names: words.list(taken) });
  return maybe.length === 0
    ? line
    : words.t('reports.maybeTaken', { line, names: words.list(maybe) });
}

export function MoveLine({
  move,
  scope,
}: {
  readonly move: ReportMove;
  readonly scope: ReportScope;
}) {
  const { document, words } = scope;
  return (
    <li className="flex flex-col gap-1">
      <span className="font-medium break-words">
        <RouteName route={move.result.route} words={words} />
      </span>
      <span className="text-small text-muted">
        {words.t('reports.stage', { n: move.stage })} ·{' '}
        {whoLine(move, nameOf(document, words), words)}
      </span>
      <span className="self-start">
        <StatusOf status={move.result.status} words={words} />
      </span>
      <RouteConcerns routeId={move.result.routeId} scope={scope} compact />
    </li>
  );
}

export function MoveCard({
  move,
  scope,
}: {
  readonly move: ReportMove;
  readonly scope: ReportScope;
}) {
  const { document, words } = scope;
  const { t } = words;
  const name = nameOf(document, words);
  const { result } = move;
  const left = move.dependents.filter(({ fit }) => fit === 'not_covered');
  const maybe = move.dependents.filter(({ fit }) => fit === 'possible' || fit === 'unknown');
  const open = result.requirements.filter((requirement) => requirement.result === 'unknown');
  const failed = result.requirements.filter((requirement) => requirement.result === false);
  const costs = result.costs.filter((cost) => cost.applies !== false);
  return (
    <article className={`${cardClass} flex min-w-0 flex-col gap-3 p-4 break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="font-medium break-words">
          <RouteName route={result.route} words={words} />
        </h4>
        <StatusOf status={result.status} words={words} />
      </div>
      <RouteConcerns routeId={result.routeId} scope={scope} />
      <p className="text-small">{whoLine(move, name, words)}</p>
      {move.principalGoesFrom !== null && (
        <p className="text-small text-muted">
          {t('plan.alreadyThere', {
            name: name(result.principalId),
            stage: move.principalGoesFrom,
          })}
        </p>
      )}
      {left.length > 0 && (
        <p className="text-small text-danger-ink">
          {t('reports.notCovered', {
            names: words.list(left.map(({ personId }) => name(personId))),
          })}
        </p>
      )}
      {maybe.length > 0 && (
        <p className="text-small text-warn-ink">
          {t('reports.maybeCovered', {
            names: words.list(maybe.map(({ personId }) => name(personId))),
          })}
        </p>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-small">
        <dt className="text-muted">{t('reports.fees')}</dt>
        <dd className="tabular-nums">
          <TotalText totals={result.totals} words={words} />
        </dd>
        {result.durations.map((duration) => (
          <Fragment key={duration.id}>
            <dt className="text-muted">{duration.title}</dt>
            <dd className="tabular-nums">
              {t('reports.durationRange', {
                min: words.duration(duration.min),
                max: words.duration(duration.max),
              })}
            </dd>
          </Fragment>
        ))}
      </dl>
      {result.stale && <p className="text-small text-warn-ink">{t('reports.stale')}</p>}
      {open.length > 0 && (
        <div className="flex flex-col gap-1 text-small">
          <p className="font-medium">{t('reports.unknownTitle')}</p>
          <ul className="list-disc pl-5">
            {open.map((requirement) => (
              <li key={requirement.id}>{requirement.title}</li>
            ))}
          </ul>
          {document.nextSteps.questions.length > 0 &&
            recommendedOf(document)?.moves.includes(move) === true && (
              <a
                href={`#${sectionIds.next}`}
                className={`${textLinkClass} self-start print:hidden`}
              >
                {t('reports.unknownAsk')}
              </a>
            )}
        </div>
      )}
      {failed.length > 0 && (
        <div className="flex flex-col gap-1 text-small">
          <p className="font-medium text-danger-ink">{t('reports.failedTitle')}</p>
          <ul className="list-disc pl-5">
            {failed.map((requirement) => (
              <li key={requirement.id}>{requirement.title}</li>
            ))}
          </ul>
        </div>
      )}
      <Disclosure
        title={t('reports.rulesTitle')}
        level={5}
        defaultOpen={false}
        className="report-print-open rounded-card border border-line px-3 print:border-0 print:px-0"
      >
        <div className="flex flex-col gap-3 pb-3 text-small">
          {[
            ...result.requirements.map((item) => ({
              key: `r:${item.id}`,
              line: item.title,
              sources: item.sources,
            })),
            ...costs.map((cost) => ({
              key: `c:${cost.costId}:${cost.personId ?? ''}`,
              line: t('reports.costLine', {
                title: cost.title,
                amount: amountText(rangeForm(cost.min, cost.max), words),
              }),
              sources: cost.sources,
            })),
            ...result.durations.map((item) => ({
              key: `d:${item.id}`,
              line: item.title,
              sources: item.sources,
            })),
          ].map((item) => (
            <div key={item.key} className="flex flex-col gap-0.5">
              <p>{item.line}</p>
              <Sources sources={item.sources} words={words} />
            </div>
          ))}
        </div>
      </Disclosure>
    </article>
  );
}

export function Arguments({
  title,
  items,
  kind,
  scope,
}: {
  readonly title: string;
  readonly items: readonly ReportArgument[];
  readonly kind: 'pro' | 'con' | 'attention';
  readonly scope: ReportScope;
}) {
  const { words } = scope;
  const marks = { pro: '+', con: '−', attention: '!' } as const;
  const tones = {
    pro: 'text-ok-ink',
    con: 'text-danger-ink',
    attention: 'text-warn-ink',
  } as const;
  return (
    <section
      aria-label={title}
      className={`${cardClass} flex flex-col gap-3 p-4 break-inside-avoid ${kind === 'attention' ? 'bg-warn-bg' : ''}`}
    >
      <h4 className="font-medium">{title}</h4>
      {items.length === 0 ? (
        <p className="text-small text-muted">{words.t('reports.noArguments')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={index} className="flex gap-2">
              <span aria-hidden="true" className={`font-bold ${tones[kind]}`}>
                {marks[kind]}
              </span>
              <ArgumentBody item={item} words={words} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ArgumentBody({
  item,
  words,
}: {
  readonly item: ReportArgument;
  readonly words: KnowledgeWords;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="break-words">{item.text}</p>
      {item.basis.length === 0 ? (
        <p className="text-caption text-muted italic">{words.t('reports.reading')}</p>
      ) : (
        item.basis.map((basis) => (
          <div key={`${basis.routeId}:${basis.itemId}`} className="flex flex-col text-caption">
            <span className="font-medium text-accent">
              {words.t('reports.basis', { title: basis.title })}
            </span>
            <Sources sources={basis.sources} words={words} />
          </div>
        ))
      )}
    </div>
  );
}

export function ArgumentColumns({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { t } = scope.words;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Arguments title={t('reports.pros')} items={strategy.pros} kind="pro" scope={scope} />
      <Arguments title={t('reports.cons')} items={strategy.cons} kind="con" scope={scope} />
      <Arguments
        title={t('reports.attention')}
        items={strategy.attention}
        kind="attention"
        scope={scope}
      />
    </div>
  );
}

export function Understood({
  scope,
  columns = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3',
}: {
  readonly scope: ReportScope;
  readonly columns?: string;
}) {
  const { document, words } = scope;
  const { t } = words;
  const { aspirations, openPoints } = document.understood;
  return (
    <div className="flex flex-col gap-3">
      {aspirations.length === 0 ? (
        <p className="text-muted">{t('reports.noAspirations')}</p>
      ) : (
        <ul className={columns}>
          {aspirations.map((aspiration, index) => (
            <li key={index} className={`${cardClass} flex flex-col gap-1 p-3 break-inside-avoid`}>
              <span
                className={`text-caption font-semibold tracking-wide uppercase ${aspiration.kind === 'deal_breaker' ? 'text-danger-ink' : 'text-accent'}`}
              >
                {t('reports.aspirationKind', { kind: aspiration.kind })}
              </span>
              <p className="break-words">{aspiration.text}</p>
            </li>
          ))}
        </ul>
      )}
      {openPoints.length > 0 && (
        <div className="flex flex-col gap-1 rounded-card border border-dashed border-line p-3">
          <p className="font-medium">{t('reports.openPoints')}</p>
          <ul className="flex flex-col gap-1 text-small text-muted">
            {openPoints.map((point, index) => (
              <li key={index} className="break-words">
                {point}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function StrategyCard({
  strategy,
  scope,
  className = '',
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
  readonly className?: string;
}) {
  const { document, words } = scope;
  const { t } = words;
  const { going } = peopleMoved(strategy, document);
  return (
    <article
      className={`${cardClass} flex min-w-0 flex-col gap-3 p-4 ${strategy.recommended ? 'border-2 border-ink' : ''} ${className}`}
    >
      <p className="text-caption font-semibold tracking-wide text-accent uppercase">
        {t(strategy.recommended ? 'reports.recommended' : 'reports.alternative')}
      </p>
      <h4 className="font-display text-lead break-words">{strategy.title}</h4>
      <p className="text-small text-muted break-words">{strategy.summary}</p>
      <StrategyFigures strategy={strategy} scope={scope} />
      <ServesReading strategy={strategy} document={document} words={words} />
      <ul className="flex flex-col gap-3">
        {strategy.moves.map((move) => (
          <MoveLine key={moveKey(move)} move={move} scope={scope} />
        ))}
      </ul>
      <p className="mt-auto text-small text-muted">
        {t('reports.whoGoes', { n: going.length, of: document.people.length })}
      </p>
      {!strategy.recommended && <StrategyDetails strategy={strategy} scope={scope} />}
    </article>
  );
}

/** An alternative in full, folded on screen and written out on paper, with its own adopt. */
export function StrategyDetails({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { t } = scope.words;
  return (
    <Disclosure
      title={t('reports.alternativeDetails')}
      level={5}
      defaultOpen={false}
      className="report-print-open rounded-card border border-line px-3 print:border-0 print:px-0"
    >
      <div className="flex flex-col gap-4 pb-3">
        <StageTimeline strategy={strategy} scope={scope} />
        <ArgumentColumns strategy={strategy} scope={scope} />
        {scope.actions !== null && (
          <div className="print:hidden">{scope.actions.adopt(strategy)}</div>
        )}
      </div>
    </Disclosure>
  );
}

/** Which wishes a strategy serves is the model's judgement, so it reads as Arca's reading. */
function ServesReading({
  strategy,
  document,
  words,
}: {
  readonly strategy: Strategy;
  readonly document: ReportDocument;
  readonly words: KnowledgeWords;
}) {
  const { aspirations } = document.understood;
  if (aspirations.length === 0) return null;
  return (
    <ArgumentBody
      item={{
        text: words.t('reports.serves', { n: strategy.serves.length, of: aspirations.length }),
        basis: [],
      }}
      words={words}
    />
  );
}

export function StrategyFigures({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { document, words } = scope;
  const { t } = words;
  const { eligible, of } = eligibleMoves(strategy);
  const { going, maybe } = peopleMoved(strategy, document);
  return (
    <dl className="grid grid-cols-3 gap-2 border-y border-line py-2 text-caption text-muted">
      <div className="flex min-w-0 flex-col">
        <dt>{t('reports.fees')}</dt>
        <dd className="text-small font-medium text-ink tabular-nums break-words">
          <TotalText totals={strategy.totals} words={words} />
        </dd>
      </div>
      <div className="flex flex-col">
        <dt>{t('reports.eligibleMoves')}</dt>
        <dd className="text-small font-medium text-ink tabular-nums">
          {t('reports.nOf', { n: eligible, of })}
        </dd>
      </div>
      <div className="flex flex-col">
        <dt>{t('reports.peopleMoved')}</dt>
        <dd className="text-small font-medium text-ink tabular-nums">
          {t('reports.nOf', { n: going.length, of: document.people.length })}
          {maybe.length > 0 && (
            <span className="block text-caption text-warn-ink">
              {t('reports.maybeGo', { n: maybe.length })}
            </span>
          )}
        </dd>
      </div>
    </dl>
  );
}

export function StageTimeline({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { t } = scope.words;
  const stages = stagesOf(strategy.moves);
  return (
    <ol className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
      {stages.map(({ stage, moves }) => (
        <li key={stage} className="flex min-w-0 flex-col gap-3">
          <p className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary print:border-2 print:border-ink print:bg-transparent print:text-ink"
            >
              {stage}
            </span>
            <span className="font-medium">{t('reports.stage', { n: stage })}</span>
          </p>
          {moves.map(({ move }) => (
            <MoveCard key={moveKey(move)} move={move} scope={scope} />
          ))}
        </li>
      ))}
    </ol>
  );
}

export function ComparisonTable({ scope }: { readonly scope: ReportScope }) {
  const { document, words } = scope;
  const { t } = words;
  const strategies = strategiesInOrder(document);
  const rows: readonly { readonly label: string; readonly cell: (s: Strategy) => ReactNode }[] = [
    { label: t('reports.compare.how'), cell: (s) => s.summary },
    {
      label: t('reports.compare.moves'),
      cell: (s) => (
        <ul className="flex flex-col gap-2">
          {s.moves.map((move) => (
            <MoveLine key={moveKey(move)} move={move} scope={scope} />
          ))}
        </ul>
      ),
    },
    { label: t('reports.fees'), cell: (s) => <TotalText totals={s.totals} words={words} /> },
    {
      label: t('reports.peopleMoved'),
      cell: (s) =>
        t('reports.nOf', { n: peopleMoved(s, document).going.length, of: document.people.length }),
    },
    {
      label: t('reports.compare.serves'),
      cell: (s) => <ServesReading strategy={s} document={document} words={words} />,
    },
    {
      label: t('reports.cons'),
      cell: (s) =>
        s.cons.length === 0 ? (
          t('reports.noArguments')
        ) : (
          <ul className="flex flex-col gap-1">
            {s.cons.map((con, index) => (
              <li key={index}>
                <ArgumentBody item={con} words={words} />
              </li>
            ))}
          </ul>
        ),
    },
  ];
  return (
    <div
      role="region"
      aria-label={t('reports.compareTable')}
      tabIndex={0}
      className="overflow-x-auto rounded-control focus-visible:outline-2 focus-visible:outline-primary"
    >
      <table className="w-full min-w-[40rem] border-collapse text-small">
        <thead>
          <tr>
            <td />
            {strategies.map((strategy, index) => (
              <th
                key={index}
                scope="col"
                className={`p-3 text-left align-bottom font-medium ${strategy.recommended ? 'bg-warn-bg' : ''}`}
              >
                <span className="block text-caption font-semibold tracking-wide text-accent uppercase">
                  {t(strategy.recommended ? 'reports.recommended' : 'reports.alternative')}
                </span>
                {strategy.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-line">
              <th
                scope="row"
                className="p-3 text-left align-top text-caption font-medium text-muted"
              >
                {row.label}
              </th>
              {strategies.map((strategy, index) => (
                <td
                  key={index}
                  className={`p-3 align-top break-words ${strategy.recommended ? 'bg-warn-bg' : ''}`}
                >
                  {row.cell(strategy)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SetAside({ scope }: { readonly scope: ReportScope }) {
  const { document, words } = scope;
  const { t } = words;
  const name = nameOf(document, words);
  if (document.setAside.length === 0) {
    return <p className="text-muted">{t('reports.noSetAside')}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {document.setAside.map((entry) => (
        <li
          key={entry.routeId}
          className="flex flex-col gap-2 border-t border-line pt-3 break-inside-avoid first:border-t-0 first:pt-0"
        >
          <p className="font-medium break-words">
            <RouteName route={entry.route} words={words} />
          </p>
          <RouteConcerns routeId={entry.routeId} scope={scope} />
          <ArgumentBody item={entry.reason} words={words} />
          {entry.results.map((result) =>
            result.failed.length === 0 ? null : (
              <div key={result.principalId} className="flex flex-col gap-1 text-small">
                <p className="flex flex-wrap items-center gap-2">
                  <StatusOf status={result.status} words={words} />
                  <span>{t('reports.failedFor', { name: name(result.principalId) })}</span>
                </p>
                <ul className="flex flex-col gap-1 pl-4">
                  {result.failed.map((item) => (
                    <li key={item.id} className="flex flex-col">
                      <span>{item.title}</span>
                      <Sources sources={item.sources} words={words} />
                    </li>
                  ))}
                </ul>
              </div>
            ),
          )}
        </li>
      ))}
    </ul>
  );
}

/** Visas Arca has not verified: named only, never with a requirement, amount or deadline. */
export function Leads({ scope }: { readonly scope: ReportScope }) {
  const { document, words, actions } = scope;
  const { t } = words;
  if (document.leads.length === 0) {
    return <p className="text-muted">{t('reports.noLeads')}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {document.leads.map((lead, index) => (
        <li
          key={index}
          className="flex flex-col gap-2 rounded-card border border-dashed border-line p-4 break-inside-avoid"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-medium break-words">
              <FlagLead code={lead.country} />
              {lead.name}
            </p>
            <StatusChip tone="unknown" label={t('reports.notVerified')} />
          </div>
          <p className="text-small text-muted">{words.country(lead.country)}</p>
          <p className="text-small break-words">{lead.reason}</p>
          {actions !== null &&
            (actions.admin ? (
              <Link
                to="/knowledge"
                hash={newRoutesSection}
                className={`${textLinkClass} self-start print:hidden`}
              >
                {t('reports.research')}
              </Link>
            ) : (
              <p className="text-caption text-muted print:hidden">{t('reports.researchAdmin')}</p>
            ))}
        </li>
      ))}
    </ul>
  );
}

export function OtherRoutes({ scope }: { readonly scope: ReportScope }) {
  const { document, words } = scope;
  const { t } = words;
  const name = nameOf(document, words);
  const total = document.otherRoutes.reduce((sum, group) => sum + group.routes.length, 0);
  if (total === 0) return null;
  return (
    <Disclosure
      title={t('reports.otherRoutes')}
      level={4}
      defaultOpen={false}
      badge={<span className="text-small text-muted tabular-nums">{total}</span>}
      className={`${cardClass} px-4 print:hidden`}
    >
      <div className="flex flex-col gap-4 pb-4">
        {document.otherRoutes.map((group) => (
          <section key={group.status} className="flex flex-col gap-2">
            <h5 className="flex items-center gap-2">
              <StatusOf status={group.status} words={words} />
              <span className="text-small text-muted tabular-nums">{group.routes.length}</span>
            </h5>
            <ul className="grid gap-x-6 gap-y-2 text-small md:grid-cols-2 xl:grid-cols-3">
              {group.routes.map((route) => (
                <li key={`${route.routeId}:${route.principalId}`} className="flex flex-col">
                  <span className="break-words">
                    <RouteName route={route.route} words={words} />
                  </span>
                  <span className="text-muted">
                    {t('results.principal', { name: name(route.principalId) })}
                  </span>
                  <RouteConcerns routeId={route.routeId} scope={scope} />
                  {route.failed.length > 0 && (
                    <span className="text-danger-ink">
                      {t('reports.failedItems', {
                        items: words.list(route.failed.map(({ title }) => title)),
                      })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Disclosure>
  );
}

function NextStep({
  index,
  title,
  body,
  action,
}: {
  readonly index: number;
  readonly title: string;
  readonly body?: ReactNode;
  readonly action: ReactNode;
}) {
  return (
    <li className={`${cardClass} flex flex-col gap-2 p-4 break-inside-avoid`}>
      <span className="font-display text-lead text-accent tabular-nums">{index}</span>
      <p className="font-medium">{title}</p>
      {body !== undefined && <div className="text-small text-muted">{body}</div>}
      {action !== null && <div className="mt-auto print:hidden">{action}</div>}
    </li>
  );
}

export function NextSteps({
  scope,
  columns = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-4',
}: {
  readonly scope: ReportScope;
  readonly columns?: string;
}) {
  const { document, words, actions } = scope;
  const { t } = words;
  const name = nameOf(document, words);
  const recommended = recommendedOf(document);
  const { questions, recognitionTracks, departureCountries } = document.nextSteps;
  const checklists = checklistLinks(document);
  const steps: {
    readonly key: string;
    readonly title: string;
    readonly body?: ReactNode;
    readonly action: ReactNode;
  }[] = [];
  if (questions.length > 0) {
    steps.push({
      key: 'questions',
      title: t('reports.next.questions', { n: questions.length }),
      body: (
        <ul className="flex flex-col gap-1">
          {questions.map((question) => {
            const asked = t(`questions.asked.${question.question}`, {
              name: name(question.personId),
            });
            const line = question.kept
              ? asked
              : t('results.askKeeper', { name: name(question.personId), question: asked });
            return (
              <li key={`${question.personId}:${question.question}`}>
                {actions !== null && question.kept ? (
                  <Link
                    to="/family/questions"
                    search={{ person: question.personId, question: question.question }}
                    className={textLinkClass}
                  >
                    {line}
                  </Link>
                ) : (
                  line
                )}
              </li>
            );
          })}
        </ul>
      ),
      action: null,
    });
  }
  if (recommended !== undefined) {
    steps.push({
      key: 'plan',
      title: t('reports.next.plan'),
      body: t('reports.next.planBody', { n: recommended.moves.length }),
      action: actions?.adopt(recommended) ?? null,
    });
  }
  for (const { routeId, personId } of checklists) {
    const move = recommended?.moves.find(({ result }) => result.routeId === routeId);
    steps.push({
      key: `checklist:${routeId}`,
      title: t('reports.next.checklist', {
        route: move?.result.route?.title ?? routeId,
      }),
      action:
        actions === null ? null : (
          <Link
            to="/family/documents"
            search={{ route: routeId, person: personId }}
            className={textLinkClass}
          >
            {t('reports.next.checklistOpen')}
          </Link>
        ),
    });
  }
  if (recognitionTracks.length > 0) {
    steps.push({
      key: 'recognition',
      title: t('reports.next.recognition'),
      body: t('reports.next.recognitionBody', {
        names: words.list([
          ...new Set(recognitionTracks.flatMap(({ personIds }) => personIds.map(name))),
        ]),
      }),
      action:
        actions === null ? null : (
          <Link to="/recognition" className={textLinkClass}>
            {t('reports.next.recognitionOpen')}
          </Link>
        ),
    });
  }
  if (departureCountries.length > 0) {
    steps.push({
      key: 'departure',
      title: t('reports.next.departure', {
        countries: words.list(departureCountries.map(words.country)),
      }),
      action:
        actions === null ? null : (
          <Link to="/departure" className={textLinkClass}>
            {t('reports.next.departureOpen')}
          </Link>
        ),
    });
  }
  return (
    <ol className={columns}>
      {steps.map((step, index) => (
        <NextStep
          key={step.key}
          index={index + 1}
          title={step.title}
          body={step.body}
          action={step.action}
        />
      ))}
    </ol>
  );
}

export function People({ scope }: { readonly scope: ReportScope }) {
  const { document } = scope;
  return (
    <ul className="flex flex-wrap gap-2">
      {document.people.map((person) => (
        <li
          key={person.id}
          className="inline-flex min-h-8 items-center gap-2 rounded-chip border border-line bg-surface px-3 text-small text-ink"
        >
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-full bg-soft text-caption font-bold"
          >
            {person.name.slice(0, 1).toUpperCase()}
          </span>
          {person.name}
        </li>
      ))}
    </ul>
  );
}

/** One row per person across the stages: where each one goes, and with which route. */
export function PersonLanes({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { document, words } = scope;
  const { t } = words;
  const stages = stagesOf(strategy.moves);
  const laneOf = (personId: string, moves: readonly { readonly move: ReportMove }[]) =>
    moves.flatMap(({ move }) => {
      if (move.result.principalId === personId) return [{ move, maybe: false }];
      const taken = move.dependents.find((dependent) => dependent.personId === personId);
      if (taken === undefined || taken.fit === 'not_covered') return [];
      return [{ move, maybe: taken.fit !== 'covered' }];
    });
  return (
    <div
      role="region"
      aria-label={t('reports.lanes')}
      tabIndex={0}
      className="overflow-x-auto rounded-control focus-visible:outline-2 focus-visible:outline-primary"
    >
      <table className="w-full min-w-[32rem] border-collapse text-small">
        <caption className="sr-only">{t('reports.lanes')}</caption>
        <thead>
          <tr>
            <td />
            {stages.map(({ stage }) => (
              <th key={stage} scope="col" className="p-2 text-left font-medium text-muted">
                {t('reports.stage', { n: stage })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {document.people.map((person) => (
            <tr key={person.id} className="border-t border-line">
              <th scope="row" className="p-2 text-left align-top font-medium">
                {person.name}
              </th>
              {stages.map(({ stage, moves }) => (
                <td key={stage} className="p-2 align-top">
                  <ul className="flex flex-col gap-1">
                    {laneOf(person.id, moves).map(({ move, maybe }) => (
                      <li
                        key={moveKey(move)}
                        className={`rounded-control px-2 py-1 break-words ${maybe ? 'border border-dashed border-warn-ink' : 'bg-soft'}`}
                      >
                        <RouteName route={move.result.route} words={words} />
                        {maybe && (
                          <span className="block text-caption text-warn-ink">
                            {t('reports.laneMaybe')}
                          </span>
                        )}
                        <RouteConcerns routeId={move.result.routeId} scope={scope} compact />
                      </li>
                    ))}
                  </ul>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A strategy drawn as a path: where the family leaves from, then each stage's destinations. */
export function JourneyPath({
  strategy,
  scope,
}: {
  readonly strategy: Strategy;
  readonly scope: ReportScope;
}) {
  const { document, words } = scope;
  const { t } = words;
  const name = nameOf(document, words);
  const departures = document.nextSteps.departureCountries;
  return (
    <ol
      aria-label={t('reports.path')}
      className="flex flex-col gap-4 md:flex-row md:items-stretch md:gap-0"
    >
      {departures.length > 0 && (
        <li className="flex items-center gap-3 md:flex-col md:items-start md:pr-6">
          <span className="font-display text-lead">
            {departures.map((code) => (
              <FlagLead key={code} code={code} />
            ))}
          </span>
          <span className="text-small text-muted">{words.list(departures.map(words.country))}</span>
        </li>
      )}
      {stagesOf(strategy.moves).map(({ stage, moves }) => (
        <li
          key={stage}
          className="flex min-w-0 flex-1 flex-col gap-2 border-l-4 border-accent pl-4 md:border-t-4 md:border-l-0 md:pt-3 md:pl-0 md:pr-6"
        >
          <span className="text-caption font-semibold tracking-wide text-accent uppercase">
            {t('reports.stage', { n: stage })}
          </span>
          {moves.map(({ move }) => (
            <span key={moveKey(move)} className="flex flex-col">
              <span className="font-medium break-words">
                <RouteName route={move.result.route} words={words} />
              </span>
              <span className="text-small text-muted">{whoLine(move, name, words)}</span>
              <RouteConcerns routeId={move.result.routeId} scope={scope} compact />
            </span>
          ))}
        </li>
      ))}
    </ol>
  );
}
