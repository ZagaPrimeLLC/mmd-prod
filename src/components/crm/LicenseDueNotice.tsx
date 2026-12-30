import Link from 'next/link';
import type { createClient } from '@/lib/supabase/server';
import { officeDay } from '@/lib/crm/cds';
import { licenseDue, type License, type LicensePerson } from '@/lib/crm/licenses';

/** One line at the top of the Overview when a license is missing, out of date or close. Counts only. */
export default async function LicenseDueNotice({ supabase }: { supabase: Awaited<ReturnType<typeof createClient>> }) {
  const { data } = await supabase.from('employees').select('*, staff_licenses(*)');
  const today = officeDay();
  const due = ((data ?? []) as unknown as (LicensePerson & { staff_licenses: License[] | null })[])
    .flatMap((p) => licenseDue(p, p.staff_licenses ?? [], today));
  if (due.length === 0) return null;
  const bad = due.filter((d) => d.state === 'expired' || d.state === 'missing').length;
  const soon = due.length - bad;
  return (
    <Link
      href="/dashboard/licenses"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
    >
      <span>
        <strong>Licenses:</strong> {[bad > 0 && `${bad} expired or missing`, soon > 0 && `${soon} running out within 60 days`].filter(Boolean).join(', ')}.
      </span>
      <span className="font-semibold underline">See who</span>
    </Link>
  );
}
