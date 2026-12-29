import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import EmployeeForm, { type Hire } from '@/components/crm/EmployeeForm';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { officeDay } from '@/lib/crm/cds';
import { loadTeam } from '@/lib/crm/team';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add staff' };

type Found = { id: string; applicants: { name: string; email: string | null; phone: string | null } | null; job_posts: { title: string } | null };

async function loadHire(supabase: Awaited<ReturnType<typeof getSession>>['supabase'], id: string): Promise<Hire | undefined> {
  const { data } = await supabase.from('applications').select('id, applicants(name, email, phone), job_posts(title)').eq('id', id).maybeSingle();
  const a = data as unknown as Found | null;
  return a?.applicants
    ? { id: a.id, full_name: a.applicants.name, email: a.applicants.email, phone: a.applicants.phone, job_title: a.job_posts?.title ?? null }
    : undefined;
}

export default async function NewEmployeePage({ searchParams }: { searchParams: Promise<{ applicant?: string }> }) {
  const { applicant } = await searchParams;
  const { supabase, role } = await getSession();
  const writes = canWrite(role);
  const from = writes && applicant && /^[0-9a-f-]{36}$/i.test(applicant) ? await loadHire(supabase, applicant) : undefined;
  const { data: workflows } = writes ? await supabase.from('workflows').select('id, name').eq('active', true).order('name') : { data: [] };
  const packs = (workflows ?? []) as { id: string; name: string }[];
  return (
    <>
      <PageHeader title="Add staff" lead="Employment details only. To add someone new and send them their onboarding pack at the same time, use Onboarding instead." />
      <div className="max-w-3xl p-5 sm:p-8">
        {writes
          ? <Card><CardHead title="Details" sub={from ? 'Filled in from their application. Check it, then add the dates.' : undefined} /><EmployeeForm person={null} team={await loadTeam(supabase)} from={from} packs={packs} today={officeDay()} /></Card>
          : <Notice>Only the operations team can add staff.</Notice>}
      </div>
    </>
  );
}
