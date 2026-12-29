import { STAGES } from '@/lib/pipeline';
import { addBusinessDays, dayLabel, officeDay } from './cds';

/**
 * When to get back to someone. Pure rules, no database. Every contact and every
 * stage change sets the next date by itself, and anyone can pick another one.
 * The log keeps how and what came of it, never what was said.
 */

export type About = 'application' | 'inquiry';
export const HOW = [
  { key: 'call', label: 'Called' }, { key: 'text', label: 'Texted' }, { key: 'email', label: 'Emailed' }, { key: 'in_person', label: 'Met in person' },
] as const;
export const OUTCOMES = [
  { key: 'reached', label: 'Reached them' }, { key: 'left_message', label: 'Left a message' }, { key: 'no_answer', label: 'No answer' },
] as const;
export type How = (typeof HOW)[number]['key'];
export type Outcome = (typeof OUTCOMES)[number]['key'];

/** Business days until the next look, by stage. No number means the work is finished. */
const APPLICANT_DAYS: Record<string, number> = { new: 1, screening: 2, ready: 1, with_coordinator: 2, appointment_set: 3 };
const REQUEST_DAYS: Record<string, number> = { new: 1, contacted: 3, qualified: 3 };
/** After this many tries with nobody reached, the page suggests closing it. */
export const TRIES = 4;

export const APPLICANT_OPEN = Object.keys(APPLICANT_DAYS);
export const REQUEST_OPEN = Object.keys(REQUEST_DAYS);
export const isOpen = (about: About, stage: string) => (about === 'application' ? APPLICANT_OPEN : REQUEST_OPEN).includes(stage);
export const stageLabel = (key: string) => STAGES.find((s) => s.key === key)?.label ?? key;

export function afterStage(about: About, stage: string, today: string): string | null {
  const days = (about === 'application' ? APPLICANT_DAYS : REQUEST_DAYS)[stage];
  return days === undefined ? null : addBusinessDays(today, days);
}

export function afterContact(about: About, stage: string, outcome: Outcome, today: string): string | null {
  if (!isOpen(about, stage)) return null;
  if (outcome === 'no_answer') return addBusinessDays(today, 1);
  if (outcome === 'left_message') return addBusinessDays(today, 2);
  return afterStage(about, stage, today);
}

export type FollowUp = {
  about: About; id: string; name: string; phone: string | null; email: string | null; what: string;
  stage: string; follow_up_on: string | null; attempts: number; last_contact_at: string | null; created_at: string;
};

export type FollowGroup = 'late' | 'today' | 'next' | 'none';
export function followGroup(f: Pick<FollowUp, 'follow_up_on'>, today: string): FollowGroup {
  if (!f.follow_up_on) return 'none';
  return f.follow_up_on < today ? 'late' : f.follow_up_on === today ? 'today' : 'next';
}

export const lastTouch = (f: Pick<FollowUp, 'attempts' | 'last_contact_at'>, today: string): string => {
  if (!f.last_contact_at || f.attempts === 0) return 'Not contacted yet';
  const day = officeDay(f.last_contact_at);
  return `${f.attempts} ${f.attempts === 1 ? 'try' : 'tries'}, last ${day === today ? 'today' : dayLabel(day)}`;
};

/** Words to copy. No health or care details, and nothing about why they wrote. */
export function followMessage(about: About, name: string, phone: string): string {
  const first = name.trim().split(/\s+/)[0] || 'there';
  return about === 'application'
    ? `Hi ${first}, this is MMD Community Care about your job application. When is a good time to talk? You can call us on ${phone}.`
    : `Hi ${first}, this is MMD Community Care. You asked us to get in touch. When is a good time to call? You can also reach us on ${phone}.`;
}
