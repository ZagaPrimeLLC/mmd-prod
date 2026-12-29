import PageHeader from '@/components/crm/PageHeader';
import { Notice } from '@/components/crm/ui';
import StaffImport from '@/components/crm/StaffImport';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { officeDay } from '@/lib/crm/cds';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Import staff list' };

export default async function StaffImportPage() {
  const { role } = await getSession();
  return (
    <>
      <PageHeader title="Import staff list" lead="Bring in current staff from a spreadsheet. You see every row before anything is saved." />
      <div className="p-5 sm:p-8">
        {canWrite(role) ? <StaffImport today={officeDay()} /> : <Notice>Only the operations team can import staff.</Notice>}
      </div>
    </>
  );
}
