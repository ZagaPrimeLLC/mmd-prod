import Link from 'next/link';
import type { createClient } from '@/lib/supabase/server';
import { cdsAlert, officeDay, type CdsAccess, type Employee } from '@/lib/crm/cds';

/** One line at the top of the Overview when someone needs a CDS follow up. Counts only. */
export default async function CdsDueNotice({ supabase }: { supabase: Awaited<ReturnType<typeof createClient>> }) {
  const { data } = await supabase.from('employees').select('*, cds_access(*)');
  const today = officeDay();
  const alerts = ((data ?? []) as unknown as (Employee & { cds_access: CdsAccess | null })[])
    .map((p) => cdsAlert(p, p.cds_access, today)).filter((a) => a !== null);
  if (alerts.length === 0) return null;
  const late = alerts.filter((a) => a.late).length;
  return (
    <Link
      href="/dashboard/cds"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
    >
      <span><strong>CDS access:</strong> {alerts.length} {alerts.length === 1 ? 'person needs' : 'people need'} a follow up{late > 0 ? `, ${late} late` : ''}.</span>
      <span className="font-semibold underline">See who</span>
    </Link>
  );
}
