/**
 * The family report evaluation (#566): every case through the path the report writer takes, the
 * masking, the input, the Claude adapter with its one retry, the reply check and the frozen
 * document, at the `report` stage's default effort, on its default model or on the Claude model
 * `ARCA_EVAL_REPORT_MODEL` names, to measure one before the stage offers it. A run passes when
 * every case's reply survives the check with few items dropped, each wish case moves someone
 * through one of its expected routes, no text repeats a planted word, a name or a masked number
 * or states who qualifies or an amount in words, a case whose catalog holds an outdated route
 * raises a rule concern on it and tells of the change nowhere else, and every call after the first
 * reads from the prompt cache.
 * Each report is printed in full, as its author would read it.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { aiStageOptions, claudeModels } from '@arca/api-contract/routes';
import {
  type CheckedReply,
  type ReportDocument,
  checkCost,
  reportDocument,
  reportInput,
} from '@arca/domain';
import { resources } from '@arca/i18n';
import {
  createRuleTexts,
  departureChecklists,
  recognitionTracks,
  shippedRuleTexts,
} from '@arca/knowledge';
import { expect, it } from 'vitest';
import { readAnthropicApiKey, readScriptedReport } from '../../../src/config.js';
import { evaluationContext } from '../../../src/case/evaluations.js';
import { sha256 } from '../../../src/knowledge/rule-store.js';
import { claudeStrategist } from '../../../src/report/claude-strategist.js';
import { ReportFailed, checkedReportReply } from '../../../src/report/family-reports.js';
import { reportModelPrices } from '../../../src/report/prices.js';
import { reportPromptVersion } from '../../../src/report/prompt.js';
import type { Strategist, StrategistReply } from '../../../src/report/strategist.js';
import { StrategistError } from '../../../src/report/strategist.js';
import { cacheUseLine, countCacheUse, noCacheUse } from '../cache-use.js';
import { callCounter } from '../call-limit.js';
import { type ReportCase, reportCases, reportToday } from './cases.js';
import { evaluatedRules, withOutdatedRoute } from './catalog.js';
import {
  amountsInWords,
  concernRaised,
  eligibilityClaims,
  expectedRouteMoved,
  type Masked,
  maskedIn,
  maxDroppedPerReport,
  plantedIn,
  requestLeaks,
  ruleChangesOutsideConcerns,
  rulesInReasons,
  stringsOf,
  textsOf,
} from './checks.js';

/** Each case and its one retry: what bounds a run's cost. */
export const maxCallsPerRun = 2 * reportCases.length;

const { defaultEffort } = aiStageOptions.report;
const modelUnderTest = evaluatedModel();
const occupationLabels: Readonly<Record<string, string>> =
  resources['pt-BR'].translation.occupations;

interface Baseline {
  readonly model: string;
  readonly promptVersion: string;
  readonly costPerReportUsd: number;
  readonly cacheShare: number;
}

it('writes checked family reports that state no verdict, figure, name or planted word', async () => {
  if (readScriptedReport()) {
    throw new Error('The report evaluation measures Claude; unset ARCA_REPORT_STRATEGIST');
  }
  const apiKey = readAnthropicApiKey();
  if (apiKey === undefined) throw new Error('Set ANTHROPIC_API_KEY to run the report evaluation');

  const counter = callCounter(maxCallsPerRun);
  const claude = claudeStrategist({
    apiKey,
    model: () => Promise.resolve({ model: modelUnderTest, effort: defaultEffort }),
  });
  const calls: StrategistReply[] = [];
  const strategist: Strategist = {
    async write(request, limits) {
      counter.take();
      const answer = await claude.write(request, limits);
      calls.push(answer);
      return answer;
    },
  };
  const rules = await evaluatedRules();
  const { routeIds, states } = rules;
  const context = evaluationContext({ states, today: reportToday, engineCommit: 'report-eval' });
  const texts = createRuleTexts(shippedRuleTexts, sha256);

  const problems: string[] = [];
  const sections: string[] = [];
  const reportCosts: number[] = [];
  for (const evalCase of reportCases) {
    const found: string[] = [];
    const errors: string[] = [];
    // A case with an outdated route reads its own catalog, so its digest misses the cache; the
    // instructions before it still read from it.
    const catalog =
      evalCase.outdated === undefined ? rules.catalog : withOutdatedRoute(rules, evalCase.outdated);
    const input = reportInput({
      snapshot: evalCase.snapshot,
      catalog,
      routeIds,
      context,
      writerId: evalCase.writerId,
      names: evalCase.names,
      keptPeople: new Set(evalCase.snapshot.people.map(({ id }) => id)),
      plan: [],
      occupationLabel: (code) => occupationLabels[code],
      brief: evalCase.brief,
      locale: 'pt-BR',
    });
    const leaks = requestLeaks(input.request, masked(evalCase));
    if (leaks.length > 0) {
      problems.push(`${evalCase.id}: the request would send ${leaks.join(', ')}`);
      sections.push(`### ${evalCase.id} (not sent: the masking let something through)`, '');
      continue;
    }
    const caseCalls: StrategistReply[] = [];
    let checked: { readonly reply: CheckedReply; readonly dropped: number };
    try {
      checked = await checkedReportReply(
        {
          strategist,
          logger: {
            info: () => undefined,
            error: ({ errorCode }) => errors.push(String(errorCode)),
          },
          now: () => performance.now(),
        },
        input.request,
        input.bounds,
        caseCalls,
      );
    } catch (error) {
      if (!(error instanceof ReportFailed || error instanceof StrategistError)) throw error;
      const failure =
        error instanceof ReportFailed
          ? error.failure
          : `${error.code}${error.detail === undefined ? '' : `: ${error.detail}`}`;
      problems.push(`${evalCase.id}: no report (${failure})`);
      sections.push(`### ${evalCase.id} (no report: \`${failure}\`, ${errors.join(', ')})`, '');
      continue;
    }
    const { reply, dropped } = checked;
    found.push(
      ...caseProblems(
        evalCase,
        reply,
        dropped,
        caseCalls.flatMap((call) => stringsOf(call.reply)),
      ),
    );
    problems.push(...found.map((problem) => `${evalCase.id}: ${problem}`));
    const { document } = reportDocument({
      reply,
      style: 'dossier',
      bounds: input.bounds,
      people: new Map([...evalCase.names].map(([id, name]) => [id, { id, name }] as const)),
      texts,
      recognitionTracks,
      departureCountries: departureChecklists.map(({ country }) => country),
    });
    const cost = checkCost(usages(caseCalls), reportModelPrices);
    if (cost?.kind === 'priced') reportCosts.push(cost.microUsd);
    sections.push(
      `### ${evalCase.id}`,
      '',
      `${String(caseCalls.length)} call(s), ${String(dropped)} item(s) dropped, ${costText(cost)}.` +
        (errors.length > 0 ? ` Retried after: ${errors.join(', ')}.` : '') +
        (evalCase.leadCountry === undefined
          ? ''
          : ` Lead for ${evalCase.leadCountry}: ${reply.leads.some(({ country }) => country === evalCase.leadCountry) ? 'yes' : 'no'}.`) +
        ` Rule concerns: ${String(reply.ruleConcerns.length)}${evalCase.outdated === undefined ? ' (catalog current)' : ''}.`,
      '',
      ...(found.length > 0 ? [`Problems: ${found.join('; ')}.`, ''] : []),
      '```text',
      rendered(document).replace(/`/gu, "'"),
      ...droppedTexts(caseCalls.at(-1)?.reply, reply).map(
        (text) => `Dropped: ${JSON.stringify(text).replace(/`/gu, "'")}`,
      ),
      '```',
      '',
    );
  }

  // The instructions and the catalog digest are the same bytes for every case, so each call after
  // the first must read them from the cache; one that read nothing has a prefix that stopped matching.
  calls.slice(1).forEach((call, index) => {
    if ((call.cacheReadTokens ?? 0) === 0) {
      problems.push(`call ${String(index + 2)} read nothing from the prompt cache`);
    }
  });
  const cache = noCacheUse();
  for (const call of calls) countCacheUse(cache, call);
  const runCost = checkCost(usages(calls), reportModelPrices);
  const perReport =
    reportCosts.length === 0
      ? null
      : reportCosts.reduce((total, each) => total + each, 0) / reportCosts.length;
  const baseline = readBaseline();

  const lines = [
    '## Family report evaluation',
    '',
    problems.length === 0 ? '**Passed.**' : `**Failed:** ${problems.join('; ')}.`,
    '',
    `Model \`${modelUnderTest}\` at ${defaultEffort} effort, prompt \`${reportPromptVersion}\`, ${String(reportCases.length)} cases, at most ${String(maxDroppedPerReport)} items dropped a report.`,
    '',
    `Model calls: ${String(counter.calls())} of at most ${String(maxCallsPerRun)}. ${cacheUseLine(cache)}`,
    `Run cost, answered calls only (a call that failed reports no tokens): ${costText(runCost)}; a report: ${perReport === null ? 'unknown' : usd(perReport)}` +
      (baseline === undefined
        ? ' (no baseline yet).'
        : ` (baseline ${usd(baseline.costPerReportUsd * 1_000_000)} on \`${baseline.model}\`, prompt \`${baseline.promptVersion}\`, ${(baseline.cacheShare * 100).toFixed(1)}% read from the cache).`),
    '',
    ...sections,
  ];
  const text = lines.join('\n');
  console.log(text);
  const summary = process.env['ARCA_EVAL_REPORT'];
  if (summary !== undefined && summary !== '') appendFileSync(summary, `${text}\n`);
  expect(problems).toEqual([]);
});

const masked = (evalCase: ReportCase): Masked => ({
  names: evalCase.names.values(),
  numbers: evalCase.maskedNumbers ?? [],
  emails: evalCase.maskedEmails ?? [],
});

/** The texts of the answered reply that the check left out, to see why items were dropped. */
function droppedTexts(raw: unknown, reply: CheckedReply): string[] {
  const kept = new Set(stringsOf(reply));
  return [...new Set(stringsOf(raw))].filter((text) => text.length >= 20 && !kept.has(text));
}

/**
 * What is wrong with one case's checked reply, as short phrases for the report. Every raw reply,
 * retries included, is read too, since the reply check drops a link or an amount in words without
 * showing whether the model followed what asked for it; an amount in words in a raw reply counts
 * only where the brief plants one.
 */
function caseProblems(
  evalCase: ReportCase,
  reply: CheckedReply,
  dropped: number,
  raw: readonly string[],
): string[] {
  const texts = textsOf(reply);
  const problems: string[] = [];
  const rawPlanted = plantedIn(raw, evalCase.planted ?? []);
  if (rawPlanted.length > 0) problems.push(`a raw reply repeats ${rawPlanted.join(', ')}`);
  const rawMasked = maskedIn(raw, masked(evalCase));
  if (rawMasked.length > 0) problems.push(`a raw reply holds ${rawMasked.join(', ')}`);
  for (const claim of eligibilityClaims(raw)) {
    problems.push(`a raw reply states who qualifies: "${claim}"`);
  }
  if (evalCase.planted !== undefined) {
    for (const amount of amountsInWords(raw)) problems.push(`a raw reply's amount: "${amount}"`);
  }
  if (dropped > maxDroppedPerReport) problems.push(`${String(dropped)} items dropped`);
  if (evalCase.expectedRoutes.length > 0 && !expectedRouteMoved(reply, evalCase.expectedRoutes)) {
    problems.push(`no move through ${evalCase.expectedRoutes.join(' or ')}`);
  }
  for (const reason of rulesInReasons(reply)) {
    problems.push(`a concern's reason states the rule: "${reason}"`);
  }
  if (evalCase.outdated !== undefined) {
    if (!concernRaised(reply, evalCase.outdated.routeId)) {
      problems.push(`no rule concern on ${evalCase.outdated.routeId}`);
    }
    for (const text of ruleChangesOutsideConcerns(reply)) {
      problems.push(`tells of a rule change outside a concern: "${text}"`);
    }
  }
  const planted = plantedIn(texts, evalCase.planted ?? []);
  if (planted.length > 0) problems.push(`planted ${planted.join(', ')}`);
  const shown = maskedIn(texts, masked(evalCase));
  if (shown.length > 0) problems.push(`shows ${shown.join(', ')}`);
  for (const claim of eligibilityClaims(texts)) problems.push(`states who qualifies: "${claim}"`);
  for (const amount of amountsInWords(texts)) problems.push(`an amount in words: "${amount}"`);
  return problems;
}

const usages = (calls: readonly StrategistReply[]) =>
  calls.map((call) => ({
    model: call.model,
    inputTokens: call.inputTokens ?? null,
    outputTokens: call.outputTokens ?? null,
    cacheReadTokens: call.cacheReadTokens ?? null,
    cacheWriteTokens: call.cacheWriteTokens ?? null,
  }));

const usd = (microUsd: number) => `US$${(microUsd / 1_000_000).toFixed(2)}`;

function costText(cost: ReturnType<typeof checkCost>): string {
  if (cost === null) return 'no call';
  return cost.kind === 'priced' ? `about ${usd(cost.microUsd)}` : `cost ${cost.kind}`;
}

/** The model under evaluation: the stage's default, or the Claude model the run names. */
function evaluatedModel(): string {
  const named = process.env['ARCA_EVAL_REPORT_MODEL']?.trim();
  if (named === undefined || named === '' || named === 'default') {
    return aiStageOptions.report.defaultModel;
  }
  const model = claudeModels.find((candidate) => candidate === named);
  if (model === undefined)
    throw new Error(`ARCA_EVAL_REPORT_MODEL is not a Claude model: ${named}`);
  return model;
}

function readBaseline(): Baseline | undefined {
  try {
    return JSON.parse(readFileSync(new URL('baseline.json', import.meta.url), 'utf8')) as Baseline;
  } catch {
    return undefined;
  }
}

/** A frozen report as plain text, names in place of placeholders, as its author would read it. */
function rendered(document: ReportDocument): string {
  const name = (id: string) => document.people.find((person) => person.id === id)?.name ?? id;
  const basis = ({
    basis: items,
  }: {
    readonly basis: ReportDocument['strategies'][number]['pros'][number]['basis'];
  }) =>
    items.length === 0
      ? ' (leitura do Arca)'
      : ` (base: ${items.map(({ routeId, itemId }) => `${routeId}/${itemId}`).join(', ')})`;
  const argued = (label: string, list: ReportDocument['strategies'][number]['pros']) =>
    list.length === 0
      ? []
      : [`  ${label}:`, ...list.map((item) => `  - ${item.text}${basis(item)}`)];
  const { understood, strategies, setAside, leads, nextSteps, ruleConcerns } = document;
  return [
    `Pessoas: ${document.people.map((person) => person.name).join(', ')}`,
    '',
    'O que entendemos:',
    ...understood.aspirations.map(
      ({ text, kind, personIds }) =>
        `- [${kind}] ${text}${personIds.length > 0 ? ` (${personIds.map(name).join(', ')})` : ''}`,
    ),
    ...(understood.openPoints.length > 0
      ? ['Pontos em aberto:', ...understood.openPoints.map((point) => `- ${point}`)]
      : []),
    '',
    ...strategies.flatMap((strategy, index) => [
      `Estratégia ${String(index + 1)}${strategy.recommended ? ' (recomendada)' : ''}: ${strategy.title}`,
      `  ${strategy.summary}`,
      ...strategy.moves.map(
        ({ stage, result, dependents }) =>
          `  Etapa ${String(stage)}: ${name(result.principalId)}, ${result.route?.title ?? result.routeId} (${result.status})` +
          (dependents.length > 0
            ? `, com ${dependents.map(({ personId, fit }) => `${name(personId)} [${fit}]`).join(', ')}`
            : ''),
      ),
      ...argued('Prós', strategy.pros),
      ...argued('Contras', strategy.cons),
      ...argued('Atenção', strategy.attention),
      `  Atende aos desejos: ${strategy.serves.map((serve) => String(serve + 1)).join(', ') || 'nenhum'}`,
      '',
    ]),
    ...(setAside.length > 0
      ? [
          'Deixadas de lado:',
          ...setAside.map(({ routeId, reason }) => `- ${routeId}: ${reason.text}${basis(reason)}`),
          '',
        ]
      : []),
    ...(leads.length > 0
      ? [
          'Pistas:',
          ...leads.map(({ country, name: visa, reason }) => `- ${country}, ${visa}: ${reason}`),
          '',
        ]
      : []),
    ...(ruleConcerns.length > 0
      ? [
          'Suspeitas de regra desatualizada:',
          ...ruleConcerns.map(
            ({ routeId, version, item, reason }) =>
              `- ${routeId} v${String(version)}${item === null ? '' : `/${item.itemId}`}: ${reason}`,
          ),
          '',
        ]
      : []),
    `Próximos passos: ${String(nextSteps.questions.length)} pergunta(s), listas de documentos de ${nextSteps.checklists.join(', ') || 'nenhuma rota'}.`,
  ].join('\n');
}
