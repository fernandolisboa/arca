import { ptBR } from '@arca/i18n/catalog';
import { describe, expect, it } from 'vitest';
import { noticeKinds } from '../src/email/notices.js';
import { noticeOf, storedMessage, type Notification } from '../src/notification/notification.js';

const to = 'owner@example.com';
const at = new Date('2026-11-04T15:30:00Z');
const dueAt = new Date('2027-01-03T15:30:00Z');

const notifications: Notification[] = noticeKinds.flatMap((kind): Notification[] => {
  if (kind === 'account_erased') return [];
  if (kind === 'new_sign_in') return [{ kind, device: { browser: 'firefox', os: 'linux' } }];
  if (kind === 'inactivity_warning') return [{ kind, dueAt }];
  if (kind === 'rule_updated') return [{ kind, route: { country: 'US', title: 'EB-5 Investor' } }];
  return [{ kind }];
});

describe('stored notification messages (spec 0005, R7)', () => {
  it.each(notifications)('stores $kind as its code and words it back as the same notice', (n) => {
    const stored = storedMessage(n);
    expect(stored.code).toBe(n.kind);
    // Through JSON, as the jsonb column returns it.
    const read = { ...stored, details: JSON.parse(JSON.stringify(stored.details)) as unknown };
    expect(noticeOf(read, to, at)).toEqual({ ...n, to, at });
  });

  it('refuses to store a rule update whose title is not one printable line', () => {
    expect(() =>
      storedMessage({ kind: 'rule_updated', route: { country: 'US', title: 'EB-5\u202e' } }),
    ).toThrow();
  });

  it('keeps only enum values and times in the details', () => {
    expect(notifications.map((n) => storedMessage(n).details)).toContainEqual({
      browser: 'firefox',
      os: 'linux',
    });
    expect(storedMessage({ kind: 'inactivity_warning', dueAt }).details).toEqual({
      dueAt: '2027-01-03T15:30:00.000Z',
    });
  });

  it.each([
    { code: 'account_erased', details: {} },
    { code: 'unknown_code', details: {} },
    { code: 'passkey_added', details: { name: 'Synthetic' } },
    { code: 'new_sign_in', details: { browser: 'firefox', os: 'linux', model: 'x' } },
    { code: 'new_sign_in', details: { browser: 'netscape', os: 'linux' } },
    { code: 'inactivity_warning', details: { dueAt: 'soon' } },
    { code: 'rule_updated', details: { country: 'US' } },
    { code: 'rule_updated', details: { country: 'us', title: 'EB-5' } },
    { code: 'rule_updated', details: { country: 'US', title: 'EB-5', reason: 'mudou' } },
    { code: 'rule_updated', details: { country: 'US', title: 'EB-5\nBcc: someone' } },
    { code: 'rule_updated', details: { country: 'US', title: 'x'.repeat(301) } },
    { code: 'rule_updated', details: { country: 'US', title: 'D7 – https://arca-filx.app/x' } },
    { code: 'rule_updated', details: { country: 'US', title: 'D7 em arca-filx.app/entrar' } },
    { code: 'rule_updated', details: { country: 'US', title: 'D7 www.example' } },
    { code: 'rule_updated', details: { country: 'US', title: 'D7 suporte@example' } },
  ])('refuses $code with details outside its closed list', (message) => {
    expect(() => noticeOf(message, to, at)).toThrow();
  });
});

describe('push text (spec 0005, R7)', () => {
  it('has a title and a body for every notification a device can receive', () => {
    const pushed = Object.keys(ptBR.push).filter((key) => key !== 'fallback');
    expect(pushed.sort()).toEqual(notifications.map(({ kind }) => kind).sort());
  });
});
