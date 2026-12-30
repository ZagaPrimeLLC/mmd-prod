import PageHeader from '@/components/crm/PageHeader';
import FollowUps from '@/components/crm/FollowUps';
import { Notice, Stat } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { officeDay } from '@/lib/crm/cds';
import { followGroup } from '@/lib/crm/follow-ups';
import { loadFollowUps } from '@/lib/crm/follow-ups-data';
import { site } from '@/lib/site';
import { AlertTriangle, CalendarClock, CalendarDays, CircleDashed } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Follow ups' };

export default async function FollowUpsPage() {
  const { supabase, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Follow ups" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include follow ups.</Notice></div>
      </>
    );
  }
  const today = officeDay();
  const { rows, error } = await loadFollowUps(supabase);
  const n = (g: string) => rows.filter((r) => followGroup(r, today) === g).length;
  return (
    <>
      <PageHeader
        title="Follow ups"
        lead="Who to get back to, and when. Note each call or message and the next date sets itself. Keep what they told you out of here."
      />
      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">Some follow ups could not be loaded: {error}</Notice>}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={AlertTriangle} label="Late" value={n('late')} sub="the date has passed" tone="alert" />
          <Stat icon={CalendarClock} label="Today" value={n('today')} />
          <Stat icon={CalendarDays} label="Coming up" value={n('next')} />
          <Stat icon={CircleDashed} label="No date" value={n('none')} sub="open, with nothing planned" />
        </section>
        <FollowUps rows={rows} canWrite={canWrite(role)} today={today} office={site.phone} />
      </div>
    </>
  );
}
