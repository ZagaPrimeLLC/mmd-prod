import type { createClient } from '@/lib/supabase/server';
import { officeDay } from './cds';
import { onStaff } from './licenses';
import { auditLines, type AuditLine, type AuditPerson } from './audit';
import { lastMonths, type Check } from './exclusions';

type Db = Awaited<ReturnType<typeof createClient>>;
export type Audited = { person: AuditPerson; lines: AuditLine[]; gaps: number };

export async function loadAudit(supabase: Db, withLeft: boolean): Promise<{ list: Audited[]; error: string | null }> {
  const today = officeDay();
  const [staff, checks] = await Promise.all([
    supabase.from('employees').select('*, trainings(*), cds_access(*), staff_licenses(*), assignments(status)').order('full_name'),
    loadChecks(supabase, lastMonths(today, 12).at(-1)!),
  ]);
  const people = ((staff.data ?? []) as unknown as AuditPerson[]).filter((p) => onStaff(p, today) || (withLeft && p.employment === 'inactive'));
  const list = people.map((person) => {
    const lines = auditLines(person, checks.rows, today);
    return { person, lines, gaps: lines.filter((l) => l.gap).length };
  });
  return { list, error: staff.error?.message ?? checks.error };
}

/** A year of checks for thirty people is past the 1,000 rows one read returns, so it goes a page at a time. */
async function loadChecks(supabase: Db, since: string): Promise<{ rows: Check[]; error: string | null }> {
  const rows: Check[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await supabase.from('exclusion_checks').select('*').gte('month', since).order('id').range(from, from + 999);
    if (error) return { rows, error: error.message };
    rows.push(...((data ?? []) as Check[]));
    if ((data ?? []).length < 1000) break;
  }
  return { rows, error: null };
}
