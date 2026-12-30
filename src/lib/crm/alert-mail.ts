import { alertHref, alertTitle, type AlertKind } from './alerts';

/**
 * The bell's alerts as an email. It says what came in and links to the CRM.
 * It has a kind and a count to work with and nothing else, so it cannot hold a
 * name or a message.
 */

/** What an administrator can tick for one person. alert_email_group() in the alert_emails migration is the same list. */
export const EMAIL_GROUPS = [
  { key: 'new',     label: 'New requests',      hint: 'website requests, appointments and job applications, as they come in' },
  { key: 'morning', label: 'Morning reminders', hint: 'late replies, follow ups, licenses, courses, packs and exclusion checks, on weekday mornings' },
] as const;
export type EmailGroup = (typeof EMAIL_GROUPS)[number]['key'];
const GROUP_KEYS: string[] = EMAIL_GROUPS.map((g) => g.key);

export const emailGroup = (kind: AlertKind): EmailGroup => (['request', 'booking', 'application'].includes(kind) ? 'new' : 'morning');
export const cleanGroups = (v: unknown): EmailGroup[] => (Array.isArray(v) ? GROUP_KEYS.filter((k) => v.includes(k)) as EmailGroup[] : []);
export const groupNames = (keys: EmailGroup[]) => EMAIL_GROUPS.filter((g) => keys.includes(g.key)).map((g) => g.label.toLowerCase()).join(' and ');

export type MailItem = { kind: AlertKind | 'test'; n: number };

const line = ({ kind, n }: MailItem): string => {
  if (kind === 'test') return 'This is a test. The alert emails are working';
  if (kind === 'request' && n > 1) return `${n} new requests from the website`;
  if (kind === 'booking' && n > 1) return `${n} new appointment requests`;
  return alertTitle(kind, n);
};

export function alertMail(items: MailItem[], crm: string): { subject: string; text: string } {
  const lines = items.map(line);
  const where = (i: MailItem) => `${crm}${i.kind === 'test' ? '/dashboard' : alertHref(i.kind, null)}`;
  const body = items.length === 1
    ? [`${lines[0]}.`, '', `Open it in the CRM: ${where(items[0])}`]
    : items.flatMap((i, at) => [`${lines[at]}.`, where(i), '']).slice(0, -1);
  return {
    subject: items.length === 1 ? (items[0].kind === 'test' ? 'MMD: Test of the alert emails' : `MMD: ${lines[0]}`) : `MMD: ${items.length} things need a look`,
    text: [...body, '', 'This email leaves out names and messages on purpose. Sign in to see them.'].join('\n'),
  };
}
