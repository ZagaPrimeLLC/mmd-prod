import type { createClient } from '@/lib/supabase/server';
import type { Role } from '@/lib/crm/nav';
import type { Range } from '@/lib/analytics/range';

/** The two reports behind the Website analytics pages. The database checks the role again. */

export const ANALYTICS_ROLES: Role[] = ['admin', 'ops', 'leadership'];
export const canSeeAnalytics = (role: Role | null) => role !== null && ANALYTICS_ROLES.includes(role);

type Client = Awaited<ReturnType<typeof createClient>>;
export type Count = { k: string; n: number };
export type Totals = { visits: number; views: number; clicks: number; contacts: number; seconds: number; requests: number; careers: number };
export type PageRow = { path: string; views: number; visits: number; seconds: number; deep: number };

export type Report = {
  now: Totals; before: Totals; since: string | null;
  days: { day: string; visits: number; views: number }[];
  hours: Record<string, number>;
  sources: { source: string | null; medium: string | null; n: number }[];
  campaigns: Count[]; devices: Record<string, number>;
  countries: Count[]; states: Count[]; towns: Count[]; small_towns: number;
  landings: Count[]; depth: Record<string, number>;
  pages: PageRow[];
  clicks: { target: string; area: string | null; n: number }[];
  contacts: Record<string, number>;
  forms: { path: string; area: string | null; n: number }[];
  scroll: Record<string, number>;
  left_for: Count[];
};

export type Live = {
  at: string; visits: number; views: number;
  minutes: { m: string; n: number }[];
  pages: Count[];
  latest: { at: string; kind: string; path: string; target: string | null }[];
};

export async function getReport(sb: Client, r: Range): Promise<Report | null> {
  const { data, error } = await sb.rpc('site_report', { p_from: r.from, p_to: r.to });
  if (error) console.error('website analytics:', error.message);
  return error ? null : (data as Report);
}

export async function getLive(sb: Client): Promise<Live | null> {
  const { data, error } = await sb.rpc('site_live');
  if (error) console.error('website analytics:', error.message);
  return error ? null : (data as Live);
}
