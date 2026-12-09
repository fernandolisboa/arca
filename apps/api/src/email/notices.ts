import type { DeviceDescription } from '@arca/api-contract/routes';
import type { I18n } from '@arca/i18n';
import type { EmailMessage, EmailSender } from './email.js';

/** The security notices (spec 0003, R7), worded for email; spec 0005 R7 delivers all but `account_erased`. */
export const noticeKinds = [
  'passkey_added',
  'new_sign_in',
  'invite_accepted',
  'passkey_revoked',
  'pending_passkey_cancelled',
  'recovery_kit_regenerated',
  'recovery_started',
  'recovery_completed',
  'recovery_locked',
  'sessions_revoked',
  'deletion_requested',
  'deletion_cancelled',
  'account_erased',
  'inactivity_warning',
  'admin_role_changed',
  'correction_requested',
  'update_requested',
  'corrector_key_changed',
  'ai_key_changed',
  'rule_updated',
] as const;
export type NoticeKind = (typeof noticeKinds)[number];

/**
 * The new-sign-in notice names the device families, and nothing more about it; the inactivity
 * warning carries its erasure time; the rule-updated notice names the route's country and visa title
 * from the public catalog (#585).
 */
export type Notice =
  | {
      readonly kind: 'new_sign_in';
      readonly to: string;
      readonly at: Date;
      readonly device: DeviceDescription;
    }
  | {
      readonly kind: 'inactivity_warning';
      readonly to: string;
      readonly at: Date;
      /** When the account is erased unless someone signs in. */
      readonly dueAt: Date;
    }
  | {
      readonly kind: 'rule_updated';
      readonly to: string;
      readonly at: Date;
      readonly route: RuleUpdatedRoute;
    }
  | { readonly kind: PlainNoticeKind; readonly to: string; readonly at: Date };

/** A route as the public catalog shows it: its destination's country code and its visa title. */
export interface RuleUpdatedRoute {
  readonly country: string;
  readonly title: string;
}

/** The notices that carry nothing but their time. */
export type PlainNoticeKind = Exclude<
  NoticeKind,
  'new_sign_in' | 'inactivity_warning' | 'rule_updated'
>;

const brasilia = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const regions = new Intl.DisplayNames(['pt-BR'], { type: 'region', fallback: 'code' });

/** Where each notice's one link points: the Relatórios list for a rule update, else the app. */
const linkPath = (kind: NoticeKind) => (kind === 'rule_updated' ? '/reports' : '/');

/** Generic text and one link to the app; no personal data beyond the recipient (spec 0003, R8). */
export function noticeMessage(i18n: I18n, origin: string, notice: Notice): EmailMessage {
  const device =
    notice.kind === 'new_sign_in'
      ? {
          browser: i18n.t('device.browser', { browser: notice.device.browser }),
          os: i18n.t('device.os', { os: notice.device.os }),
        }
      : {};
  const body = i18n.t(`email.notice.${notice.kind}.body`, {
    when: brasilia.format(notice.at),
    ...device,
    ...(notice.kind === 'inactivity_warning' ? { dueAt: brasilia.format(notice.dueAt) } : {}),
    ...(notice.kind === 'rule_updated'
      ? {
          country: regions.of(notice.route.country) ?? notice.route.country,
          visa: notice.route.title,
        }
      : {}),
  });
  return {
    to: notice.to,
    subject: i18n.t(`email.notice.${notice.kind}.subject`),
    text: [
      body,
      i18n.t('email.link', { url: `${origin}${linkPath(notice.kind)}` }),
      i18n.t('email.signature'),
    ].join('\n\n'),
  };
}

export interface Notices {
  send(notice: Notice): Promise<void>;
}

export function createNotices({
  email,
  i18n,
  origin,
}: {
  readonly email: EmailSender;
  readonly i18n: I18n;
  readonly origin: string;
}): Notices {
  return { send: (notice) => email.send(noticeMessage(i18n, origin, notice)) };
}
