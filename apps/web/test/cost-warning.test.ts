import { describe, expect, it } from 'vitest';
import { costWarning } from '../src/settings/cost-warning.js';

describe("a stage model's cost warning", () => {
  it('warns that Fable costs about twice the default Opus', () => {
    expect(costWarning('research', 'claude-fable-5-2')).toEqual({
      base: 'claude-opus-5-5',
      factor: 2,
    });
  });

  it('says nothing on the default model', () => {
    expect(costWarning('report', 'claude-opus-5-5')).toBeUndefined();
  });

  it('says nothing where the stage default is not the base it was measured against', () => {
    expect(costWarning('validation', 'claude-fable-5-2')).toBeUndefined();
  });
});
