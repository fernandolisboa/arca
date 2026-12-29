import { ApiError, routes } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { stagesOf, writtenMoves } from '../src/plan/moves.js';
import { UnreachableError } from '../src/requests.js';
import { reportRouteSearch, reportsListSearch } from '../src/report/links.js';
import {
  checklistLinks,
  concernsOn,
  durationText,
  eligibleMoves,
  flaggedRoutes,
  peopleMoved,
  recommendedOf,
  requestView,
  startRefusal,
  strategiesInOrder,
} from '../src/report/shape.js';
import { people, reportDocument } from './report-document.js';

const document = routes.getFamilyReport.response.schema.shape.document.parse(reportDocument);
const recommended = document.strategies[1];
if (recommended === undefined) throw new Error('The fixture has two strategies');

describe('a family report on the screen', () => {
  it('finds the rule concerns on a route, and each flagged route once', () => {
    expect(concernsOn(document, 'pt-a').map(({ reason }) => reason)).toEqual([
      'Uma reforma de 2025 pode ter mudado esta regra.',
      'A rota pode ter mudado.',
    ]);
    expect(concernsOn(document, 'pt-b')).toEqual([]);
    expect(flaggedRoutes(document).map(({ routeId }) => routeId)).toEqual(['pt-a']);
  });

  it('finds the recommended strategy and puts it first', () => {
    expect(recommendedOf(document)?.title).toBe('Todos juntos com Ana');
    expect(strategiesInOrder(document).map(({ title }) => title)).toEqual([
      'Todos juntos com Ana',
      'Bruno abre o caminho',
    ]);
  });

  it('groups a strategy’s moves by stage, first stage first', () => {
    expect(
      stagesOf(recommended.moves).map(({ stage, moves }) => [
        stage,
        moves.map(({ move }) => move.result.routeId),
      ]),
    ).toEqual([
      [1, ['pt-a']],
      [2, ['pt-b']],
    ]);
  });

  it('counts who a strategy moves, keeping apart those the engine could not settle', () => {
    const [alternative] = document.strategies;
    if (alternative === undefined) throw new Error('The fixture has two strategies');
    expect(peopleMoved(recommended, document)).toEqual({
      going: [people.ana, people.bruno],
      maybe: [people.caio],
    });
    expect(peopleMoved(alternative, document)).toEqual({ going: [people.bruno], maybe: [] });
  });

  it('counts the moves the engine found eligible', () => {
    expect(eligibleMoves(recommended)).toEqual({ eligible: 1, of: 2 });
  });

  it('writes a strategy as the family plan takes it', () => {
    expect(writtenMoves(recommended.moves)).toEqual([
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

describe('the report screens’ links', () => {
  it.each([
    [{ id: people.ana }, { id: people.ana }],
    [{ id: 'not-an-id' }, { id: '' }],
    [{ id: 7 }, { id: '' }],
    [{}, { id: '' }],
  ])('reads a report link %o', (search, read) => {
    expect(reportRouteSearch(search)).toEqual(read);
  });

  it.each([
    [{ write: true }, { write: true }],
    [{ write: 'true' }, { write: true }],
    [{ write: 'yes' }, {}],
    [
      { request: '0d6f3c4e-1b2a-4c5d-8e9f-0a1b2c3d4e5f' },
      { request: '0d6f3c4e-1b2a-4c5d-8e9f-0a1b2c3d4e5f' },
    ],
    [{ request: 'not-a-request' }, {}],
    [{ request: 7 }, {}],
    [
      { write: true, request: '0d6f3c4e-1b2a-4c5d-8e9f-0a1b2c3d4e5f' },
      { write: true, request: '0d6f3c4e-1b2a-4c5d-8e9f-0a1b2c3d4e5f' },
    ],
    [{}, {}],
  ])('reads the list link %o', (search, read) => {
    expect(reportsListSearch(search)).toEqual(read);
  });
});

describe('a duration on the report', () => {
  const words = {
    duration: (value: string) => `[${value}]`,
    t: (_key: string, { min, max }: { min: string; max: string }) => `${min} a ${max}`,
  } as unknown as Parameters<typeof durationText>[1];

  it('says equal ends once and a range with both', () => {
    expect(durationText({ min: 'P2Y', max: 'P2Y' }, words)).toBe('[P2Y]');
    expect(durationText({ min: 'P2M', max: 'P4M' }, words)).toBe('[P2M] a [P4M]');
  });
});
