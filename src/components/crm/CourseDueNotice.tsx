import Link from 'next/link';
import type { createClient } from '@/lib/supabase/server';
import { officeDay } from '@/lib/crm/cds';
import { courseDue, type CoursePerson, type CourseRow } from '@/lib/crm/courses';

/** One line at the top of the Overview when a state course is late or close. Counts only. */
export default async function CourseDueNotice({ supabase }: { supabase: Awaited<ReturnType<typeof createClient>> }) {
  const { data } = await supabase.from('employees').select('*, trainings(*)');
  const today = officeDay();
  const each = ((data ?? []) as unknown as (CoursePerson & { trainings: CourseRow[] | null })[])
    .map((p) => courseDue(p, p.trainings ?? [], today)).filter((d) => d.length > 0);
  if (each.length === 0) return null;
  const late = each.filter((d) => d.some((v) => v.state === 'late')).length;
  const people = (n: number) => `${n} ${n === 1 ? 'person has' : 'people have'}`;
  return (
    <Link
      href="/dashboard/training"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
    >
      <span><strong>State courses:</strong> {late > 0 ? `${people(late)} late courses` : `${people(each.length)} courses due within 14 days`}.</span>
      <span className="font-semibold underline">See who</span>
    </Link>
  );
}
