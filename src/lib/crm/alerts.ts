import { addBusinessDays, officeDay } from './cds';

/** What the bell says. The database keeps a kind and a count, never a name or a message. */

export type AlertKind = 'request' | 'booking' | 'application' | 'unanswered' | 'license' | 'course' | 'pack' | 'follow_up' | 'exclusion';
export type TeamAlert = { id: string; kind: AlertKind; about: string | null; n: number; created_at: string; read_at: string | null };

export function alertTitle(kind: AlertKind, n: number): string {
  const one = n === 1;
  switch (kind) {
    case 'request':     return 'New request from the website';
    case 'booking':     return 'New appointment request';
    case 'application': return one ? 'New job application' : `${n} new job applications`;
    case 'unanswered':  return one ? '1 request has waited more than a business day' : `${n} requests have waited more than a business day`;
    case 'license':     return one ? '1 license or certificate needs a look' : `${n} licenses or certificates need a look`;
    case 'course':      return one ? '1 state course is due or late' : `${n} state courses are due or late`;
    case 'follow_up':   return one ? '1 follow up is due today' : `${n} follow ups are due today`;
    case 'exclusion':   return one ? '1 person still needs their exclusion checks' : `${n} people still need their exclusion checks`;
    case 'pack':        return one ? '1 onboarding pack is past its due date' : `${n} onboarding packs are past their due date`;
  }
}

export function alertHref(kind: AlertKind, about: string | null): string {
  if (kind === 'application') return '/dashboard/recruitment';
  if (kind === 'license') return '/dashboard/licenses';
  if (kind === 'course') return '/dashboard/training';
  if (kind === 'follow_up') return '/dashboard/follow-ups';
  if (kind === 'exclusion') return '/dashboard/exclusions';
  if (kind === 'pack') return '/dashboard/onboarding';
  return about ? `/dashboard/inbox?r=${about}` : '/dashboard/inbox';
}

/** The email for the same alert. It says something came in and links to the CRM, and nothing else. */
export function alertEmail(kind: AlertKind, n: number, crm: string): { subject: string; text: string } {
  const title = alertTitle(kind, n);
  return {
    subject: `MMD: ${title}`,
    text: [
      `${title}.`,
      '',
      `Open it in the CRM: ${crm}${alertHref(kind, null)}`,
      '',
      'This email leaves out names and messages on purpose. Sign in to see them.',
    ].join('\n'),
  };
}

// ── Reply times. The website promises an answer within one business day. ────

const clock = (at: Date | string) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(new Date(at));

/** Same rule as reply_due() in the request_alerts migration. */
export function replyLate(createdAt: string, now: Date = new Date()): boolean {
  return `${officeDay(now)}T${clock(now)}` > `${addBusinessDays(officeDay(createdAt), 1)}T${clock(createdAt)}`;
}

/** "3 hours", "2 days". */
export function waited(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `${Math.round(hours / 24)} days`;
}

export type Asked = { status: string; created_at: string; answered_at?: string | null };
const OPEN = ['new', 'requested'];

/** The middle first reply time, so one slow answer does not hide the usual one. */
export function replySummary(rows: Asked[], now: Date = new Date()) {
  const waiting = rows.filter((r) => OPEN.includes(r.status));
  const times = rows.filter((r) => r.answered_at)
    .map((r) => Date.parse(r.answered_at!) - Date.parse(r.created_at)).sort((a, b) => a - b);
  const mid = times.length >> 1;
  return {
    waiting: waiting.length,
    late: waiting.filter((r) => replyLate(r.created_at, now)).length,
    answered: times.length,
    usual: times.length === 0 ? null : times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2,
  };
}
