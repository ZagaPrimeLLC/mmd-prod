import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import EmployeeForm from '@/components/crm/EmployeeForm';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { loadTeam } from '@/lib/crm/team';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add staff' };

export default async function NewEmployeePage() {
  const { supabase, role } = await getSession();
  const writes = canWrite(role);
  return (
    <>
      <PageHeader title="Add staff" lead="Employment details only. To add someone new and send them their onboarding pack at the same time, use Onboarding instead." />
      <div className="max-w-3xl p-5 sm:p-8">
        {writes
          ? <Card><CardHead title="Details" /><EmployeeForm person={null} team={await loadTeam(supabase)} /></Card>
          : <Notice>Only the operations team can add staff.</Notice>}
      </div>
    </>
  );
}
