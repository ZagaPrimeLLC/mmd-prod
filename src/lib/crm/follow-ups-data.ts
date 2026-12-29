import type { createClient } from '@/lib/supabase/server';
import { APPLICANT_OPEN, REQUEST_OPEN, type FollowUp } from './follow-ups';

type Db = Awaited<ReturnType<typeof createClient>>;
type App = {
  id: string; stage: string; follow_up_on: string | null; contact_attempts: number; last_contact_at: string | null; created_at: string;
  applicants: { name: string; phone: string | null; email: string | null } | null; job_posts: { title: string } | null;
};
type Ask = {
  id: string; status: string; name: string; phone: string | null; email: string | null; service_interested: string | null;
  follow_up_on: string | null; contact_attempts: number; last_contact_at: string | null; created_at: string;
};

/** Every open applicant and request, soonest follow up first and undated ones last. */
export async function loadFollowUps(supabase: Db): Promise<{ rows: FollowUp[]; error: string | null }> {
  const [apps, asks] = await Promise.all([
    supabase.from('applications')
      .select('id, stage, follow_up_on, contact_attempts, last_contact_at, created_at, applicants(name, phone, email), job_posts(title)')
      .in('stage', APPLICANT_OPEN).order('follow_up_on', { nullsFirst: false }).limit(1000),
    supabase.from('inquiries')
      .select('id, status, name, phone, email, service_interested, follow_up_on, contact_attempts, last_contact_at, created_at')
      .in('status', REQUEST_OPEN).order('follow_up_on', { nullsFirst: false }).limit(1000),
  ]);
  const rows: FollowUp[] = [
    ...((apps.data ?? []) as unknown as App[]).map((a) => ({
      about: 'application' as const, id: a.id, name: a.applicants?.name ?? 'Unknown', phone: a.applicants?.phone ?? null, email: a.applicants?.email ?? null,
      what: a.job_posts?.title ? `Applied for ${a.job_posts.title}` : 'Job applicant', stage: a.stage,
      follow_up_on: a.follow_up_on, attempts: a.contact_attempts, last_contact_at: a.last_contact_at, created_at: a.created_at,
    })),
    ...((asks.data ?? []) as unknown as Ask[]).map((q) => ({
      about: 'inquiry' as const, id: q.id, name: q.name, phone: q.phone, email: q.email,
      what: q.service_interested === 'dsp-application' ? 'Job interest from the website' : 'Request from the website', stage: q.status,
      follow_up_on: q.follow_up_on, attempts: q.contact_attempts, last_contact_at: q.last_contact_at, created_at: q.created_at,
    })),
  ].sort((a, b) => (a.follow_up_on ?? '9').localeCompare(b.follow_up_on ?? '9') || a.created_at.localeCompare(b.created_at));
  return { rows, error: apps.error?.message ?? asks.error?.message ?? null };
}
