import PageHeader from '@/components/crm/PageHeader';
import DocumentForm from '@/components/crm/DocumentForm';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a document' };

export default async function NewDocumentPage() {
  const { role } = await getSession();
  return (
    <>
      <PageHeader title="Add a document" lead="A policy, a procedure or a blank form the team uses." />
      <div className="max-w-3xl p-5 sm:p-8">
        {canWrite(role) ? <Card><CardHead title="Details" /><DocumentForm doc={null} /></Card> : <Notice>Only the operations team can add documents.</Notice>}
      </div>
    </>
  );
}
