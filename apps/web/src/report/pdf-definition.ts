import type { ReportDocument } from '@arca/api-contract/client';
import type { Content, Margins, TDocumentDefinitions } from 'pdfmake/interfaces.js';
import type { DocumentWords } from '../knowledge/document-words.js';
import { axes, palettes } from '@arca/ui/theme';
import { totalsText } from '../results/amount.js';
import {
  type ReportArgument,
  type ReportMove,
  type Strategy,
  checklistLinks,
  concernsOn,
  eligibleMoves,
  checklistTitle,
  flaggedRoutes,
  moveOutline,
  moveRules,
  nameOf,
  peopleMoved,
  questionLine,
  recognitionNames,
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

/** Paper is always light: the default theme's light palette. */
const { ink, muted, line, accent, warnBg, warnInk, okInk, dangerInk } =
  palettes[axes.theme.default].light;

/** A4 in points, with the margins the pages keep. */
const pageWidth = 595.28;
const sideMargin = 40;
const contentWidth = pageWidth - 2 * sideMargin;
/** A move with at most this many rules stays on one page. */
const unbreakableRules = 5;

const statusColors: Record<Status, string> = {
  eligible: okInk,
  needs_assessment: warnInk,
  missing_information: warnInk,
  pending_activation: warnInk,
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

function upper(value: string, words: DocumentWords): string {
  return value.toLocaleUpperCase(words.language);
}

function label(value: string, words: DocumentWords): Content {
  return text(upper(value, words), 'label', { margin: edges(0, 0, 0, 2) });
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

/** A section on a page of its own, or right after the previous one when `follows`. */
function section(
  title: string,
  lead: string,
  body: Content[],
  { follows = false }: { readonly follows?: boolean } = {},
): Content {
  return {
    stack: [text(title, 'section'), text(lead, 'lead'), ...body],
    ...(follows ? { margin: edges(0, 16, 0, 0) } : { pageBreak: 'before' as const }),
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
        text(t('reports.concern.route'), 'small', { bold: true, color: warnInk }),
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

function figure(name: string, value: string, words: DocumentWords): Content {
  return { stack: [label(name, words), text(value, 'small')] };
}

function moveBlock(move: ReportMove, document: ReportDocument, words: DocumentWords): Content {
  const { t } = words;
  const name = nameOf(document, words);
  const { result } = move;
  const { notCovered, maybeCovered, unknown, failed } = moveOutline(move);
  const names = (people: typeof notCovered) =>
    words.list(people.map(({ personId }) => name(personId)));
  const rules = moveRules(move, words);
  return {
    unbreakable: rules.length <= unbreakableRules,
    margin: edges(0, 0, 0, 12),
    stack: [
      {
        canvas: [
          { type: 'line', x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.5, lineColor: line },
        ],
        margin: edges(0, 0, 0, 6),
      },
      {
        columns: [
          text(routeTitle(result.route, words), 'route', { width: '*' }),
          statusText(result.status, words, { width: 'auto' }),
        ],
        columnGap: 8,
      },
      text(
        t('reports.file.moveLine', {
          stage: t('reports.stage', { n: move.stage }),
          who: whoLine(move, name, words),
        }),
        'small',
        { color: muted, margin: edges(0, 2, 0, 4) },
      ),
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
      ...(notCovered.length === 0
        ? []
        : [
            text(t('reports.notCovered', { names: names(notCovered) }), 'small', {
              color: dangerInk,
            }),
          ]),
      ...(maybeCovered.length === 0
        ? []
        : [
            text(t('reports.maybeCovered', { names: names(maybeCovered) }), 'small', {
              color: warnInk,
            }),
          ]),
      {
        columns: [
          figure(
            t('reports.fees'),
            totalsText(result.totals, words) ?? t('reports.noCosts'),
            words,
          ),
          ...result.durations.map((duration) =>
            figure(
              duration.title,
              t('reports.durationRange', {
                min: words.duration(duration.min),
                max: words.duration(duration.max),
              }),
              words,
            ),
          ),
        ],
        columnGap: 12,
        margin: edges(0, 4, 0, 4),
      },
      ...(result.stale ? [text(t('reports.stale'), 'small', { color: warnInk })] : []),
      ...(unknown.length === 0
        ? []
        : [
            text(t('reports.unknownTitle'), 'small', { bold: true, margin: edges(0, 4, 0, 0) }),
            { ul: unknown.map(({ title }) => text(title, 'small')) },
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
      label(t(strategy.recommended ? 'reports.recommended' : 'reports.alternative'), words),
      text(strategy.title, 'strategy'),
      text(strategy.summary, 'small', { color: muted, margin: edges(0, 2, 0, 8) }),
      {
        columns: [
          figure(
            t('reports.fees'),
            totalsText(strategy.totals, words) ?? t('reports.noCosts'),
            words,
          ),
          figure(t('reports.eligibleMoves'), t('reports.nOf', { n: eligible, of }), words),
          figure(
            t('reports.peopleMoved'),
            [
              t('reports.nOf', { n: going.length, of: total }),
              ...(maybe.length === 0 ? [] : [t('reports.maybeGo', { n: maybe.length })]),
            ].join(' '),
            words,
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

function cover(document: ReportDocument, words: DocumentWords, notice: string | null): Content[] {
  const { t } = words;
  const name = nameOf(document, words);
  const flagged = flaggedRoutes(document);
  const strategies = strategiesInOrder(document);
  return [
    text(upper(t('reports.kicker', { date: words.date(document.writtenOn) }), words), 'kicker'),
    text(recommendedOf(document)?.title ?? t('reports.untitled'), 'title', {
      margin: edges(0, 8, 0, 12),
    }),
    ...(notice === null ? [] : [box([text(notice, 'small', { bold: true })], warnBg)]),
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
    label(t('reports.peopleTitle'), words),
    text(words.list(document.people.map(({ id }) => name(id))), 'small', {
      margin: edges(0, 0, 0, 16),
    }),
    label(t('reports.compareTitle'), words),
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
            text(upper(t('reports.aspirationKind', { kind: aspiration.kind }), words), 'label', {
              color: aspiration.kind === 'deal_breaker' ? dangerInk : accent,
            }),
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
          ul: questions.map((question) => text(questionLine(question, name, words), 'small')),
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
    steps.push({ title: checklistTitle(document, routeId, words), body: [] });
  }
  if (recognitionTracks.length > 0) {
    steps.push({
      title: t('reports.next.recognition'),
      body: [
        text(
          t('reports.next.recognitionBody', {
            names: words.list(recognitionNames(document, name)),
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

/**
 * The report as a document definition; the same arguments always give the same definition.
 * `notice` is what the reader's page says above the report, such as its being out of date.
 */
export function reportPdf(
  document: ReportDocument,
  words: DocumentWords,
  notice: string | null = null,
): TDocumentDefinitions {
  const { t } = words;
  const strategies = strategiesInOrder(document);
  const footerLine = t('reports.kicker', { date: words.date(document.writtenOn) });
  return {
    pageSize: 'A4',
    pageMargins: edges(sideMargin, 48, sideMargin, 56),
    info: { title: t('reports.documentLabel'), creator: t('app.name') },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: ink, lineHeight: 1.25 },
    styles,
    footer: (page, pages) => ({
      columns: [
        text(footerLine, 'note'),
        text(t('reports.file.page', { page, pages }), 'note', { alignment: 'right' }),
      ],
      margin: edges(sideMargin, 16, sideMargin, 0),
    }),
    content: [
      ...cover(document, words, notice),
      understood(document, words),
      section(
        t('reports.strategiesTitle', { n: strategies.length }),
        t('reports.recommendedLead'),
        strategies.map((strategy, index) => strategyBlock(strategy, index, document, words)),
      ),
      section(t('reports.setAsideTitle'), t('reports.setAsideLead'), setAside(document, words)),
      section(t('reports.leadsTitle'), t('reports.leadsLead'), leads(document, words), {
        follows: true,
      }),
      nextSteps(document, words),
    ],
  };
}

/**
 * The definition with the reader's password, when they set one. PDF 1.7 extension level 3 is the
 * strongest method pdfmake writes: AES-256 content under security handler revision 5, which checks
 * the password with a single SHA-256 and has no integrity check, so only a long or random password
 * protects the file (ADR-0046). The password is never kept anywhere else.
 */
export function withPassword(
  definition: TDocumentDefinitions,
  password: string,
): TDocumentDefinitions {
  if (password === '') return definition;
  return { ...definition, userPassword: password, version: '1.7ext3' };
}
