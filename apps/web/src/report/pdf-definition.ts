import type { ReportDocument } from '@arca/api-contract/client';
import type { Content, Margins, TDocumentDefinitions } from 'pdfmake/interfaces.js';
import type { DocumentWords } from '../knowledge/document-words.js';
import { amountText, rangeForm, totalsText } from '../results/amount.js';
import {
  type ReportArgument,
  type ReportMove,
  type Strategy,
  checklistLinks,
  concernsOn,
  eligibleMoves,
  flaggedRoutes,
  nameOf,
  peopleMoved,
  recommendedOf,
  strategiesInOrder,
  whoLine,
} from './shape.js';

/**
 * The family report as a PDF document definition, built only from the stored document (ADR-0046).
 * Every text is a plain string, so nothing a model wrote is read as markup; the only links are the
 * knowledge base's source URLs; and the definition names no image or font to fetch.
 */

type Source = ReportMove['result']['requirements'][number]['sources'][number];
type Status = ReportMove['result']['status'];

/** The light palette of the app's default theme: paper is always light. */
const ink = '#1A1A1D';
const muted = '#5C5959';
const line = '#ECEBEA';
const accent = '#945424';
const warnBg = '#FFFBEB';
const okInk = '#166534';
const dangerInk = '#9B1C1C';

const statusColors: Record<Status, string> = {
  eligible: okInk,
  needs_assessment: accent,
  missing_information: accent,
  pending_activation: accent,
  not_eligible: muted,
  unavailable: muted,
};

const styles = {
  kicker: { fontSize: 9, bold: true, color: accent, characterSpacing: 1 },
  title: { fontSize: 26, bold: true, color: ink, lineHeight: 1.1 },
  section: { fontSize: 16, bold: true, color: ink, margin: edges(0, 0, 0, 4) },
  lead: { fontSize: 10, color: muted, margin: edges(0, 0, 0, 10) },
  strategy: { fontSize: 14, bold: true, color: ink },
  route: { fontSize: 11, bold: true, color: ink },
  label: { fontSize: 8, bold: true, color: accent, characterSpacing: 0.5 },
  small: { fontSize: 9, color: ink },
  note: { fontSize: 8, color: muted },
  source: { fontSize: 7.5, color: muted },
} as const satisfies TDocumentDefinitions['styles'];

/** Left, top, right and bottom, in points. */
function edges(left: number, top: number, right: number, bottom: number): Margins {
  return [left, top, right, bottom];
}

/** Plain text in a style; the text is never parsed, whoever wrote it. */
function text(value: string, style: keyof typeof styles, more: object = {}): Content {
  return { text: value, style, ...more };
}

function label(value: string): Content {
  return text(value.toLocaleUpperCase(), 'label', { margin: edges(0, 0, 0, 2) });
}

function sourceLines(sources: readonly Source[], words: DocumentWords): Content[] {
  return sources.map((source) =>
    text(
      words.t('reports.file.source', {
        title: source.title,
        url: source.url,
        date: words.date(source.verifiedAt),
      }),
      'source',
      { link: source.url },
    ),
  );
}

function section(title: string, lead: string | null, body: Content[], breakBefore = true): Content {
  return {
    stack: [text(title, 'section'), ...(lead === null ? [] : [text(lead, 'lead')]), ...body],
    ...(breakBefore ? { pageBreak: 'before' as const } : { margin: edges(0, 16, 0, 0) }),
  };
}

/** A tinted box, for notices and the attention column. */
function box(body: Content[], fill: string): Content {
  return {
    table: { widths: ['*'], body: [[{ stack: body, fillColor: fill, margin: edges(6, 5, 6, 5) }]] },
    layout: 'noBorders',
    margin: edges(0, 0, 0, 8),
  };
}

function concernBox(document: ReportDocument, routeId: string, words: DocumentWords): Content[] {
  const { t } = words;
  const concerns = concernsOn(document, routeId);
  if (concerns.length === 0) return [];
  return [
    box(
      [
        text(t('reports.concern.route'), 'small', { bold: true, color: accent }),
        ...concerns.flatMap(({ item, reason }) => [
          ...(item === null
            ? []
            : [text(t('reports.concern.item', { title: item.title }), 'small')]),
          {
            text: [{ text: `${t('reports.concern.reason')} `, italics: true }, reason],
            style: 'small',
          },
        ]),
      ],
      warnBg,
    ),
  ];
}

function routeTitle(route: ReportMove['result']['route'], words: DocumentWords): string {
  if (route === null) return words.t('reports.noVersion');
  return words.t('reports.file.route', {
    title: route.title,
    country: words.country(route.country),
  });
}

function statusText(status: Status, words: DocumentWords, more: object = {}): Content {
  return text(words.t('results.status', { status }), 'small', {
    bold: true,
    color: statusColors[status],
    ...more,
  });
}

function figure(name: string, value: string): Content {
  return { stack: [label(name), text(value, 'small')] };
}

function moveBlock(move: ReportMove, document: ReportDocument, words: DocumentWords): Content {
  const { t } = words;
  const name = nameOf(document, words);
  const { result } = move;
  const left = move.dependents.filter(({ fit }) => fit === 'not_covered');
  const maybe = move.dependents.filter(({ fit }) => fit === 'possible' || fit === 'unknown');
  const open = result.requirements.filter(({ result: met }) => met === 'unknown');
  const failed = result.requirements.filter(({ result: met }) => met === false);
  const costs = result.costs.filter(({ applies }) => applies !== false);
  const names = (people: typeof left) => words.list(people.map(({ personId }) => name(personId)));
  const rules = [
    ...result.requirements.map((item) => ({ line: item.title, sources: item.sources })),
    ...costs.map((cost) => ({
      line: t('reports.costLine', {
        title: cost.title,
        amount: amountText(rangeForm(cost.min, cost.max), words),
      }),
      sources: cost.sources,
    })),
    ...result.durations.map((item) => ({ line: item.title, sources: item.sources })),
  ];
  return {
    unbreakable: rules.length < 6,
    margin: edges(0, 0, 0, 12),
    stack: [
      {
        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: line }],
        margin: edges(0, 0, 0, 6),
      },
      {
        columns: [
          text(routeTitle(result.route, words), 'route', { width: '*' }),
          statusText(result.status, words, { width: 'auto' }),
        ],
        columnGap: 8,
      },
      text(`${t('reports.stage', { n: move.stage })} · ${whoLine(move, name, words)}`, 'small', {
        color: muted,
        margin: edges(0, 2, 0, 4),
      }),
      ...concernBox(document, result.routeId, words),
      ...(move.principalGoesFrom === null
        ? []
        : [
            text(
              t('plan.alreadyThere', {
                name: name(result.principalId),
                stage: move.principalGoesFrom,
              }),
              'small',
              { color: muted },
            ),
          ]),
      ...(left.length === 0
        ? []
        : [text(t('reports.notCovered', { names: names(left) }), 'small', { color: dangerInk })]),
      ...(maybe.length === 0
        ? []
        : [text(t('reports.maybeCovered', { names: names(maybe) }), 'small', { color: accent })]),
      {
        columns: [
          figure(t('reports.fees'), totalsText(result.totals, words) ?? t('reports.noCosts')),
          ...result.durations.map((duration) =>
            figure(
              duration.title,
              t('reports.durationRange', {
                min: words.duration(duration.min),
                max: words.duration(duration.max),
              }),
            ),
          ),
        ],
        columnGap: 12,
        margin: edges(0, 4, 0, 4),
      },
      ...(result.stale ? [text(t('reports.stale'), 'small', { color: accent })] : []),
      ...(open.length === 0
        ? []
        : [
            text(t('reports.unknownTitle'), 'small', { bold: true, margin: edges(0, 4, 0, 0) }),
            { ul: open.map(({ title }) => text(title, 'small')) },
          ]),
      ...(failed.length === 0
        ? []
        : [
            text(t('reports.failedTitle'), 'small', {
              bold: true,
              color: dangerInk,
              margin: edges(0, 4, 0, 0),
            }),
            { ul: failed.map(({ title }) => text(title, 'small')) },
          ]),
      text(t('reports.rulesTitle'), 'small', { bold: true, margin: edges(0, 6, 0, 2) }),
      ...rules.map(({ line: rule, sources }) => ({
        stack: [text(rule, 'small'), ...sourceLines(sources, words)],
        margin: edges(0, 0, 0, 3),
      })),
    ],
  };
}

function argumentBody(item: ReportArgument, words: DocumentWords): Content[] {
  return [
    text(item.text, 'small'),
    ...(item.basis.length === 0
      ? [text(words.t('reports.reading'), 'note', { italics: true })]
      : item.basis.flatMap((basis) => [
          text(words.t('reports.basis', { title: basis.title }), 'note', {
            bold: true,
            color: accent,
          }),
          ...sourceLines(basis.sources, words),
        ])),
  ];
}

function argumentList(
  title: string,
  items: readonly ReportArgument[],
  mark: string,
  color: string,
  words: DocumentWords,
): Content {
  return {
    stack: [
      text(title, 'small', { bold: true, margin: edges(0, 0, 0, 3) }),
      ...(items.length === 0
        ? [text(words.t('reports.noArguments'), 'note')]
        : items.map((item) => ({
            columns: [
              text(mark, 'small', { bold: true, color, width: 10 }),
              { stack: argumentBody(item, words), width: '*' },
            ],
            margin: edges(0, 0, 0, 5),
          }))),
    ],
  };
}

function strategyBlock(
  strategy: Strategy,
  index: number,
  document: ReportDocument,
  words: DocumentWords,
): Content {
  const { t } = words;
  const { eligible, of } = eligibleMoves(strategy);
  const { going, maybe } = peopleMoved(strategy, document);
  const total = document.people.length;
  const aspirations = document.understood.aspirations.length;
  return {
    ...(index > 0 ? { pageBreak: 'before' as const } : {}),
    stack: [
      label(t(strategy.recommended ? 'reports.recommended' : 'reports.alternative')),
      text(strategy.title, 'strategy'),
      text(strategy.summary, 'small', { color: muted, margin: edges(0, 2, 0, 8) }),
      {
        columns: [
          figure(t('reports.fees'), totalsText(strategy.totals, words) ?? t('reports.noCosts')),
          figure(t('reports.eligibleMoves'), t('reports.nOf', { n: eligible, of })),
          figure(
            t('reports.peopleMoved'),
            [
              t('reports.nOf', { n: going.length, of: total }),
              ...(maybe.length === 0 ? [] : [t('reports.maybeGo', { n: maybe.length })]),
            ].join(' '),
          ),
        ],
        columnGap: 12,
        margin: edges(0, 0, 0, 6),
      },
      ...(aspirations === 0
        ? []
        : [
            text(t('reports.serves', { n: strategy.serves.length, of: aspirations }), 'note', {
              italics: true,
              margin: edges(0, 0, 0, 2),
            }),
            text(t('reports.reading'), 'note', { margin: edges(0, 0, 0, 8) }),
          ]),
      ...strategy.moves.map((move) => moveBlock(move, document, words)),
      {
        columns: [
          argumentList(t('reports.pros'), strategy.pros, '+', okInk, words),
          argumentList(t('reports.cons'), strategy.cons, '−', dangerInk, words),
        ],
        columnGap: 16,
        margin: edges(0, 4, 0, 8),
      },
      box([argumentList(t('reports.attention'), strategy.attention, '!', accent, words)], warnBg),
    ],
  };
}

function cover(document: ReportDocument, words: DocumentWords): Content[] {
  const { t } = words;
  const name = nameOf(document, words);
  const flagged = flaggedRoutes(document);
  const strategies = strategiesInOrder(document);
  return [
    text(
      t('reports.kicker', { date: words.date(document.writtenOn) }).toLocaleUpperCase(),
      'kicker',
    ),
    text(recommendedOf(document)?.title ?? t('reports.untitled'), 'title', {
      margin: edges(0, 8, 0, 12),
    }),
    ...(flagged.length === 0
      ? []
      : [
          box(
            [
              text(t('reports.concern.top'), 'small', { bold: true }),
              text(
                t('reports.concern.topRoutes', {
                  routes: words.list(flagged.map(({ route }) => routeTitle(route, words))),
                }),
                'small',
              ),
            ],
            warnBg,
          ),
        ]),
    text(t('reports.notice'), 'note', { margin: edges(0, 0, 0, 16) }),
    label(t('reports.peopleTitle')),
    text(words.list(document.people.map(({ id }) => name(id))), 'small', {
      margin: edges(0, 0, 0, 16),
    }),
    label(t('reports.compareTitle')),
    {
      table: {
        headerRows: 1,
        widths: ['*', '*', 'auto', 'auto'],
        body: [
          [
            t('reports.file.strategy'),
            t('reports.compare.how'),
            t('reports.fees'),
            t('reports.peopleMoved'),
          ].map((header) => text(header, 'note', { bold: true })),
          ...strategies.map((strategy) => [
            text(
              strategy.recommended
                ? t('reports.recommendedTab', { title: strategy.title })
                : strategy.title,
              'small',
              { bold: strategy.recommended },
            ),
            text(strategy.summary, 'small'),
            text(totalsText(strategy.totals, words) ?? t('reports.noCosts'), 'small'),
            text(
              t('reports.nOf', {
                n: peopleMoved(strategy, document).going.length,
                of: document.people.length,
              }),
              'small',
            ),
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    },
  ];
}

function understood(document: ReportDocument, words: DocumentWords): Content {
  const { t } = words;
  const { aspirations, openPoints } = document.understood;
  return section(t('reports.understoodTitle'), t('reports.understoodLead'), [
    ...(aspirations.length === 0
      ? [text(t('reports.noAspirations'), 'small', { color: muted })]
      : aspirations.map((aspiration) => ({
          stack: [
            text(
              t('reports.aspirationKind', { kind: aspiration.kind }).toLocaleUpperCase(),
              'label',
              {
                color: aspiration.kind === 'deal_breaker' ? dangerInk : accent,
              },
            ),
            text(aspiration.text, 'small'),
          ],
          margin: edges(0, 0, 0, 6),
        }))),
    ...(openPoints.length === 0
      ? []
      : [
          text(t('reports.openPoints'), 'small', { bold: true, margin: edges(0, 6, 0, 2) }),
          { ul: openPoints.map((point) => text(point, 'small', { color: muted })) },
        ]),
  ]);
}

function setAside(document: ReportDocument, words: DocumentWords): Content[] {
  const { t } = words;
  const name = nameOf(document, words);
  if (document.setAside.length === 0) return [text(t('reports.noSetAside'), 'small')];
  return document.setAside.map((entry) => ({
    margin: edges(0, 0, 0, 10),
    stack: [
      text(routeTitle(entry.route, words), 'route'),
      ...concernBox(document, entry.routeId, words),
      ...argumentBody(entry.reason, words),
      ...entry.results.flatMap((result) =>
        result.failed.length === 0
          ? []
          : [
              {
                columns: [
                  statusText(result.status, words, { width: 'auto' }),
                  text(t('reports.failedFor', { name: name(result.principalId) }), 'small', {
                    width: '*',
                  }),
                ],
                columnGap: 6,
                margin: edges(0, 4, 0, 2),
              },
              ...result.failed.map((item) => ({
                stack: [text(item.title, 'small'), ...sourceLines(item.sources, words)],
                margin: edges(10, 0, 0, 3),
              })),
            ],
      ),
    ],
  }));
}

function leads(document: ReportDocument, words: DocumentWords): Content[] {
  const { t } = words;
  if (document.leads.length === 0) return [text(t('reports.noLeads'), 'small')];
  return document.leads.map((lead) => ({
    margin: edges(0, 0, 0, 8),
    stack: [
      {
        columns: [
          text(lead.name, 'route', { width: '*' }),
          text(t('reports.notVerified'), 'small', { bold: true, color: muted, width: 'auto' }),
        ],
      },
      text(words.country(lead.country), 'note'),
      text(lead.reason, 'small'),
    ],
  }));
}

function nextSteps(document: ReportDocument, words: DocumentWords): Content {
  const { t } = words;
  const name = nameOf(document, words);
  const recommended = recommendedOf(document);
  const { questions, recognitionTracks, departureCountries } = document.nextSteps;
  const steps: { readonly title: string; readonly body: Content[] }[] = [];
  if (questions.length > 0) {
    steps.push({
      title: t('reports.next.questions', { n: questions.length }),
      body: [
        {
          ul: questions.map((question) => {
            const asked = t(`questions.asked.${question.question}`, {
              name: name(question.personId),
            });
            return text(
              question.kept
                ? asked
                : t('results.askKeeper', { name: name(question.personId), question: asked }),
              'small',
            );
          }),
        },
      ],
    });
  }
  if (recommended !== undefined) {
    steps.push({
      title: t('reports.next.plan'),
      body: [text(t('reports.next.planBody', { n: recommended.moves.length }), 'small')],
    });
  }
  for (const { routeId } of checklistLinks(document)) {
    const move = recommended?.moves.find(({ result }) => result.routeId === routeId);
    steps.push({
      title: t('reports.next.checklist', { route: move?.result.route?.title ?? routeId }),
      body: [],
    });
  }
  if (recognitionTracks.length > 0) {
    steps.push({
      title: t('reports.next.recognition'),
      body: [
        text(
          t('reports.next.recognitionBody', {
            names: words.list([
              ...new Set(recognitionTracks.flatMap(({ personIds }) => personIds.map(name))),
            ]),
          }),
          'small',
        ),
      ],
    });
  }
  if (departureCountries.length > 0) {
    steps.push({
      title: t('reports.next.departure', {
        countries: words.list(departureCountries.map(words.country)),
      }),
      body: [],
    });
  }
  return section(
    t('reports.nextTitle'),
    t('reports.nextLead'),
    steps.map((step, index) => ({
      columns: [
        text(String(index + 1), 'strategy', { color: accent, width: 20 }),
        { stack: [text(step.title, 'small', { bold: true }), ...step.body], width: '*' },
      ],
      margin: edges(0, 0, 0, 8),
    })),
  );
}

/** The report as a document definition; the same document always gives the same definition. */
export function reportPdf(document: ReportDocument, words: DocumentWords): TDocumentDefinitions {
  const { t } = words;
  const strategies = strategiesInOrder(document);
  const footerLine = t('reports.kicker', { date: words.date(document.writtenOn) });
  return {
    pageSize: 'A4',
    pageMargins: edges(40, 48, 40, 56),
    info: { title: t('reports.documentLabel'), creator: t('app.name') },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: ink, lineHeight: 1.25 },
    styles,
    footer: (page, pages) => ({
      columns: [
        text(footerLine, 'note'),
        text(t('reports.file.page', { page, pages }), 'note', { alignment: 'right' }),
      ],
      margin: edges(40, 16, 40, 0),
    }),
    content: [
      ...cover(document, words),
      understood(document, words),
      section(
        t('reports.strategiesTitle', { n: strategies.length }),
        t('reports.recommendedLead'),
        strategies.map((strategy, index) => strategyBlock(strategy, index, document, words)),
      ),
      section(t('reports.setAsideTitle'), t('reports.setAsideLead'), setAside(document, words)),
      section(t('reports.leadsTitle'), t('reports.leadsLead'), leads(document, words), false),
      nextSteps(document, words),
    ],
  };
}

/**
 * The definition with the reader's password, when they set one: AES-256, the strongest method
 * the format offers (PDF 1.7 extension level 3). The password is never kept anywhere else.
 */
export function withPassword(
  definition: TDocumentDefinitions,
  password: string,
): TDocumentDefinitions {
  if (password === '') return definition;
  return { ...definition, userPassword: password, version: '1.7ext3' };
}
