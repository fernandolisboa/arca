import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { shownRouteResult, shownRouteResultSchema } from '../../src/case/shown-result.js';
import { catalog, input, today } from '../report/fixtures.js';

describe('shownRouteResult', () => {
  it('shows only the fields its schema names, never the missing facts', () => {
    const { results } = input().bounds;
    const withMissing = results.find(({ missingFacts }) => missingFacts.length > 0);
    if (withMissing === undefined) throw new Error('The fixture family misses a fact');
    const shown = shownRouteResult({ catalog, states: today.states, personId: (id) => id })(
      withMissing,
    );
    expect(shown).not.toHaveProperty('missingFacts');
    const strict = z.strictObject(shownRouteResultSchema(z.string()).shape);
    expect(strict.safeParse(shown).success).toBe(true);
  });
});
