import { describe, expect, it } from 'vitest';
import {
  isRefusedPassword,
  minPasswordLength,
  passwordProblem,
  suggestedPassword,
} from '../src/report/file-password.js';

describe('the password on a report file', () => {
  it('suggests 24 random base32 characters in groups of four', () => {
    expect(suggestedPassword()).toMatch(/^(?:[0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/u);
    expect(suggestedPassword()).not.toBe(suggestedPassword());
  });

  it('maps every byte to the alphabet evenly', () => {
    const bytes = (value: number) => (array: Uint8Array<ArrayBuffer>) => array.fill(value);
    expect(suggestedPassword(bytes(0))).toBe('0000-0000-0000-0000-0000-0000');
    expect(suggestedPassword(bytes(255))).toBe('ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ');
    expect(suggestedPassword(bytes(32))).toBe('0000-0000-0000-0000-0000-0000');
  });

  it('leaves the file open with no password and refuses a short one', () => {
    expect(passwordProblem('')).toBeNull();
    expect(passwordProblem('a'.repeat(minPasswordLength - 1))).toBe('short');
    expect(passwordProblem('a'.repeat(minPasswordLength))).toBeNull();
  });

  it('counts characters as the format does, without the ones it drops', () => {
    expect(passwordProblem('\u00AD'.repeat(20))).toBe('short');
    expect(passwordProblem(`${'a'.repeat(minPasswordLength - 1)}\u200B\u200B`)).toBe('short');
    expect(passwordProblem('ação'.repeat(3))).toBeNull();
  });

  it('tells a refused character from any other failure', () => {
    expect(isRefusedPassword(new Error('Unassigned code point, see https://example.test'))).toBe(
      true,
    );
    expect(isRefusedPassword(new Error('Prohibited character, see x'))).toBe(true);
    expect(isRefusedPassword(new Error('out of memory'))).toBe(false);
    expect(isRefusedPassword('Prohibited character')).toBe(false);
  });
});
