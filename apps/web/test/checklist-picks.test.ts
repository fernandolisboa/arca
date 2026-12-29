import type { FamilyPlan, RouteResult } from '@arca/api-contract/client';
import { describe, expect, it } from 'vitest';
import { planPicks, routePicks } from '../src/checklist/picks.js';

type Status = RouteResult['status'];

const titles: Record<string, { readonly title: string; readonly country: string }> = {
  'pt-work': { title: 'Trabalho', country: 'PT' },
  'pt-income': { title: 'Renda', country: 'PT' },
  'ar-work': { title: 'Trabalho', country: 'AR' },
};

/** A result with only what the picks read; IDs and titles are invented. */
const result = (routeId: string, principalId: string, status: Status = 'eligible'): RouteResult => {
  const named = titles[routeId];
  return {
    routeId,
    principalId,
    status,
    route: named === undefined ? null : { ...named, original: null },
  } as unknown as RouteResult;
};

const move = (stage: number, of: RouteResult): FamilyPlan['moves'][number] =>
  ({ stage, result: of, dependents: [] }) as unknown as FamilyPlan['moves'][number];

const names: Record<string, string> = { AR: 'Argentina', PT: 'Portugal' };
const name = (code: string) => names[code] ?? code;

describe('the routes Documentos offers from the family plan', () => {
  it('lists them by stage, each for its own principal', () => {
    const picks = planPicks([
      move(2, result('pt-work', 'bia')),
      move(1, result('ar-work', 'ana', 'not_eligible')),
    ]);
    expect(picks.map(({ routeId, principalId }) => [routeId, principalId])).toEqual([
      ['ar-work', 'ana'],
      ['pt-work', 'bia'],
    ]);
  });

  it('leaves out a move whose route has no checklist to show', () => {
    expect(
      planPicks([
        move(1, result('pt-work', 'ana', 'unavailable')),
        move(1, result('pt-income', 'ana', 'pending_activation')),
        move(1, result('unnamed', 'ana')),
      ]),
    ).toEqual([]);
  });
});

describe('the routes Documentos finds by search', () => {
  it('lists every route once, by country then title', () => {
    const picks = routePicks(
      [result('pt-work', 'ana'), result('ar-work', 'ana'), result('pt-income', 'ana')],
      [],
      name,
      'pt-BR',
    );
    expect(picks.map(({ routeId }) => routeId)).toEqual(['ar-work', 'pt-income', 'pt-work']);
  });

  it('opens a route for the person who stands best on it', () => {
    const [pick] = routePicks(
      [
        result('pt-work', 'ana', 'not_eligible'),
        result('pt-work', 'bia', 'missing_information'),
        result('pt-work', 'caio', 'eligible'),
      ],
      [],
      name,
      'pt-BR',
    );
    expect(pick?.principalId).toBe('caio');
  });

  it('opens a route in the plan for its principal in the plan', () => {
    const [pick] = routePicks(
      [result('pt-work', 'ana'), result('pt-work', 'bia', 'not_eligible')],
      [move(1, result('pt-work', 'bia', 'not_eligible'))],
      name,
      'pt-BR',
    );
    expect(pick?.principalId).toBe('bia');
  });

  it('falls back to who stands best when the plan’s principal has no checklist', () => {
    const [pick] = routePicks(
      [result('pt-work', 'ana', 'unavailable'), result('pt-work', 'bia')],
      [move(1, result('pt-work', 'ana'))],
      name,
      'pt-BR',
    );
    expect(pick?.principalId).toBe('bia');
  });

  it('leaves out a route with no checklist to show, and a person for whom it has none', () => {
    const picks = routePicks(
      [
        result('pt-work', 'ana', 'unavailable'),
        result('pt-income', 'ana', 'pending_activation'),
        result('ar-work', 'ana', 'pending_activation'),
        result('ar-work', 'bia', 'not_eligible'),
      ],
      [],
      name,
      'pt-BR',
    );
    expect(picks.map(({ routeId, principalId }) => [routeId, principalId])).toEqual([
      ['ar-work', 'bia'],
    ]);
  });
});
