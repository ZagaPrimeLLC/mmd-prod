import PageHeader from '@/components/crm/PageHeader';
import SystemForm from '@/components/crm/SystemForm';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a system' };

export default async function NewSystemPage() {
  const { supabase, role } = await getSession();
  const { data } = await supabase.from('systems').select('id, name').is('archived_at', null).order('position');
  return (
    <>
      <PageHeader title="Add a system" lead="A website or program the team signs in to. The name, the address and one line are enough to start." />
      <div className="max-w-4xl p-5 sm:p-8">
        {canWrite(role) ? <Card><CardHead title="Details" /><SystemForm system={null} others={(data ?? []) as { id: string; name: string }[]} /></Card> : <Notice>Only the operations team can add systems.</Notice>}
      </div>
    </>
  );
}
