import Link from 'next/link';
import { Plus } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import SystemsHub, { SystemLogo, type NoteView } from '@/components/crm/SystemsHub';
import { Card, Empty, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { dayLabel, officeDay } from '@/lib/crm/cds';
import { loadTeam } from '@/lib/crm/team';
import type { System, SystemNote } from '@/lib/crm/systems';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Systems' };

export default async function SystemsPage({ searchParams }: { searchParams: Promise<{ away?: string }> }) {
  const away = (await searchParams).away === '1';
  const { supabase, role } = await getSession();
  const writes = canWrite(role);
  const [{ data, error }, { data: noted }, team] = await Promise.all([
    supabase.from('systems').select('*').order('position').order('name'),
    supabase.from('system_notes').select('*').is('archived_at', null).order('created_at', { ascending: false }).limit(500),
    loadTeam(supabase),
  ]);
  const systems = ((data ?? []) as System[]).filter((s) => Boolean(s.archived_at) === away);
  const notes: NoteView[] = ((noted ?? []) as SystemNote[]).map((n) => ({
    id: n.id, system_id: n.system_id, body: n.body, who: team.find((t) => t.user_id === n.author)?.name ?? 'Someone on the team', when: dayLabel(officeDay(n.created_at)),
  }));

  return (
    <>
      <PageHeader
        title={away ? 'Systems put away' : 'Systems'}
        lead="Every outside system we work in, what each one is for, and how the work moves between them."
        actions={writes ? (
          <Link href="/dashboard/systems/new" className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-dark"><Plus className="h-4 w-4" /> Add a system</Link>
        ) : undefined}
      />
      <div className="space-y-8 p-5 sm:p-8">
        {error && <Notice tone="warn">The systems could not be loaded: {error.message}</Notice>}
        {systems.length === 0 && <Card><div className="p-5"><Empty>{away ? 'Nothing has been put away.' : 'Nothing here yet. Add the first system the team signs in to.'}</Empty></div></Card>}
        {away ? systems.length > 0 && (
          <Card>
            <ul className="divide-y divide-slate-100">
              {systems.map((s) => (
                <li key={s.id} className="flex items-center gap-4 px-5 py-3.5">
                  <SystemLogo s={s} className="h-10 w-24 border border-slate-200 p-1" />
                  <Link href={`/dashboard/systems/${s.id}`} className="text-sm font-semibold text-navy-deep underline underline-offset-2">{s.name}</Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : systems.length > 0 && <SystemsHub systems={systems} notes={notes} writes={writes} />}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-slate-600">
          <p>Names and logos belong to their owners, and are here only to point to them.</p>
          {writes && <Link href={away ? '/dashboard/systems' : '/dashboard/systems?away=1'} className="font-semibold text-navy underline">{away ? 'Back to the systems' : 'See what was put away'}</Link>}
        </div>
      </div>
    </>
  );
}
