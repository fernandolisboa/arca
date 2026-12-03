import { ApiError, routes } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { UnreachableError } from '../src/requests.js';
import {
  checklistLinks,
  eligibleMoves,
  peopleMoved,
  planMoves,
  recommendedOf,
  requestView,
  stagesOfStrategy,
  startRefusal,
  strategiesInOrder,
} from '../src/report/shape.js';
import { people, reportDocument } from './report-document.js';

const document = routes.getFamilyReport.response.schema.shape.document.parse(reportDocument);
const recommended = document.strategies[1];
if (recommended === undefined) throw new Error('The fixture has two strategies');

describe('a family report on the screen', () => {
  it('finds the recommended strategy and puts it first', () => {
    expect(recommendedOf(document)?.title).toBe('Todos juntos com Ana');
    expect(strategiesInOrder(document).map(({ title }) => title)).toEqual([
      'Todos juntos com Ana',
      'Bruno abre o caminho',
    ]);
  });

  it('groups a strategy’s moves by stage, first stage first', () => {
    expect(
      stagesOfStrategy(recommended).map(({ stage, moves }) => [
        stage,
        moves.map(({ result }) => result.routeId),
      ]),
    ).toEqual([
      [1, ['pt-a']],
      [2, ['pt-b']],
    ]);
  });

  it('counts the people a strategy moves, leaving out those a route does not cover', () => {
    const [alternative] = document.strategies;
    if (alternative === undefined) throw new Error('The fixture has two strategies');
    expect(peopleMoved(recommended, document)).toEqual([people.ana, people.bruno, people.caio]);
    expect(peopleMoved(alternative, document)).toEqual([people.bruno]);
  });

  it('counts the moves the engine found eligible', () => {
    expect(eligibleMoves(recommended)).toEqual({ eligible: 1, of: 2 });
  });

  it('writes a strategy as the family plan takes it', () => {
    expect(planMoves(recommended)).toEqual([
      { stage: 2, routeId: 'pt-b', principalId: people.ana, dependentIds: [people.caio] },
      {
        stage: 1,
        routeId: 'pt-a',
        principalId: people.ana,
        dependentIds: [people.bruno, people.caio],
      },
    ]);
  });

  it('links each checklist to the recommended move’s principal', () => {
    expect(checklistLinks(document)).toEqual([
      { routeId: 'pt-a', personId: people.ana },
      { routeId: 'pt-b', personId: people.ana },
    ]);
  });
});

describe('a report request', () => {
  const state = {
    requestId: '44444444-4444-4444-8444-444444444444',
    requestedAt: '2026-12-03T10:00:00Z',
  } as const;

  it.each([
    [{ state: 'running', failure: null, reportId: null }, { kind: 'writing' }],
    [{ state: 'stalled', failure: null, reportId: null }, { kind: 'stalled' }],
    [
      { state: 'finished', failure: null, reportId: people.ana },
      { kind: 'written', reportId: people.ana },
    ],
    [
      { state: 'finished', failure: null, reportId: null },
      { kind: 'failed', failure: 'deleted' },
    ],
    [
      { state: 'failed', failure: 'timeout', reportId: null },
      { kind: 'failed', failure: 'timeout' },
    ],
  ] as const)('reads %o', (answer, view) => {
    expect(requestView({ ...state, ...answer })).toEqual(view);
  });

  it.each([
    [new ApiError(409, 'report_live'), 'live'],
    [new ApiError(409, 'report_cap'), 'cap'],
    [new ApiError(429, 'rate_limited'), 'daily'],
    [new ApiError(503, 'report_unavailable'), 'unavailable'],
    [new ApiError(503, 'report_not_started'), 'notStarted'],
    [new ApiError(404, 'not_found'), 'noCase'],
    [new UnreachableError('offline'), 'unreachable'],
    [new Error('other'), 'other'],
  ])('words a refused start', (error, refusal) => {
    expect(startRefusal(error)).toBe(refusal);
  });
});
