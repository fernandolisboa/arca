import { describe, expect, it } from 'vitest';
import { strategistFor } from '../src/report/environment.js';
import { scriptedStrategist } from '../src/report/scripted-strategist.js';

const model = () => Promise.resolve({ model: 'claude-opus-5-5', effort: 'medium' as const });

describe('the strategist each deployment has (#566)', () => {
  it.each([
    ['production', 'sk-ant-test', true],
    ['preview', 'sk-ant-test', true],
    ['development', 'sk-ant-test', true],
    ['production', undefined, false],
    ['preview', undefined, false],
    ['development', undefined, false],
  ] as const)('%s with key %j has one: %s', (environment, key, has) => {
    expect(strategistFor(environment, key, model) !== undefined).toBe(has);
  });

  it('gives the scripted strategist only to a development server that asks for it', () => {
    expect(strategistFor('development', undefined, model, true)).toBe(scriptedStrategist);
    expect(strategistFor('preview', undefined, model, true)).toBeUndefined();
    expect(strategistFor('production', 'sk-ant-test', model, true)).toBeDefined();
    expect(strategistFor('production', 'sk-ant-test', model, true)).not.toBe(scriptedStrategist);
    expect(strategistFor('production', undefined, model, true)).toBeUndefined();
  });
});
