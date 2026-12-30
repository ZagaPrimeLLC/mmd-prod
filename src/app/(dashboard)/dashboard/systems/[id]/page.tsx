import Link from 'next/link';
import { notFound } from 'next/navigation';
import PageHeader from '@/components/crm/PageHeader';
import SystemForm from '@/components/crm/SystemForm';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import type { System } from '@/lib/crm/systems';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'System' };

export default async function SystemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, role } = await getSession();
  const [{ data }, { data: all }] = await Promise.all([
    supabase.from('systems').select('*').eq('id', id).maybeSingle(),
    supabase.from('systems').select('id, name').is('archived_at', null).order('position'),
  ]);
  if (!data) notFound();
  const s = data as System;
  return (
    <>
      <PageHeader title={s.name} lead={s.purpose} />
      <div className="max-w-4xl space-y-6 p-5 sm:p-8">
        <Link href="/dashboard/systems" className="text-xs font-semibold text-navy underline">Back to the systems</Link>
        {s.archived_at && <Notice>This one was put away and is not on the page.</Notice>}
        {canWrite(role)
          ? <Card><CardHead title="Change it" sub="Its notes stay as they are" /><SystemForm system={s} others={((all ?? []) as { id: string; name: string }[]).filter((o) => o.id !== s.id)} /></Card>
          : <Notice>Only the operations team can change this.</Notice>}
      </div>
    </>
  );
}
