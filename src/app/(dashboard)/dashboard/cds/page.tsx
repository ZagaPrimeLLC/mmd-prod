import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill } from '@/components/crm/ui';
import { CdsQuick, RunCheck } from '@/components/crm/CdsActions';
import CdsSend from '@/components/crm/CdsSend';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import {
  ALERT_TEXT, CDS_STATUSES, EMPLOYMENT_LABELS, cdsAlert, cdsMeta, cdsStatus, dayLabel, nextSendDay, officeDay,
  type CdsAccess, type CdsStatus, type Employee,
} from '@/lib/crm/cds';
import { sender } from '@/lib/crm/cds-deliver';
import { CDS_ADDRESS, outcome, type CdsEmail } from '@/lib/crm/cds-mail';
import { loadTeam } from '@/lib/crm/team';
import { Bell, KeyRound, Mail, Send } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CDS access' };

type Row = Employee & { cds_access: CdsAccess | null };

export default async function CdsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase, role, profile }, params] = await Promise.all([getSession(), searchParams]);
  const writes = canWrite(role);
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="CDS access" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include CDS access records.</Notice></div>
      </>
    );
  }

  const [{ data, error }, { data: setup }, { data: emails }, team] = await Promise.all([
    supabase.from('employees').select('*, cds_access(*)').order('full_name'),
    supabase.from('cds_setup').select('send_to').maybeSingle(),
    supabase.from('cds_emails').select('*').order('created_at', { ascending: false }).limit(20),
    loadTeam(supabase),
  ]);
  const sent = (emails ?? []) as CdsEmail[];
  const today = officeDay();
  const all = ((data ?? []) as unknown as Row[])
    .map((p) => ({ ...p, status: cdsStatus(p, p.cds_access, today), alert: cdsAlert(p, p.cds_access, today) }))
    // Someone who left and never had access has nothing to track.
    .filter((p) => p.employment !== 'inactive' || p.status === 'removal_due' || p.status === 'removed');

  const due = all.filter((p) => p.alert).sort((a, b) => Number(b.alert!.late) - Number(a.alert!.late) || a.alert!.dueOn.localeCompare(b.alert!.dueOn));
  const filter = CDS_STATUSES.find((s) => s.key === params.status)?.key as CdsStatus | undefined;
  const shown = filter ? all.filter((p) => p.status === filter) : all;
  const toRequest = all.filter((p) => p.alert?.kind === 'send');
  const toRemove = all.filter((p) => p.alert?.kind === 'remove');
  const send = nextSendDay();

  return (
    <>
      <PageHeader
        title="CDS access"
        lead="Who already has a College of Direct Support login from another agency, and whether MMD has secondary access to it."
        actions={writes ? <RunCheck due={due.length} late={due.filter((p) => p.alert!.late).length} /> : null}
      />

      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">The list could not be loaded: {error.message}</Notice>}

        <Card>
          <CardHead title="Due now" sub={`${due.length} to follow up, ${due.filter((p) => p.alert!.late).length} late`} icon={Bell} />
          {due.length === 0 ? (
            <div className="p-5"><Empty>Nothing is due today.</Empty></div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {due.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
                  <div className="min-w-0">
                    <Link href={`/dashboard/people/${p.id}`} className="text-sm font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{p.full_name}</Link>
                    <p className="mt-0.5 text-sm text-slate-700">{ALERT_TEXT[p.alert!.kind]}</p>
                    <p className={`mt-0.5 text-xs ${p.alert!.late ? 'font-bold text-red-700' : 'text-slate-500'}`}>
                      {p.alert!.late ? 'Late. ' : ''}
                      {p.alert!.kind === 'remove' ? `Last day was ${dayLabel(p.alert!.dueOn)}` : `Due since ${dayLabel(p.alert!.dueOn)}`}
                    </p>
                  </div>
                  {writes && <CdsQuick id={p.id} name={p.full_name} kind={p.alert!.kind} />}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {writes && (
          <Card>
            <CardHead title="Email CDS" sub={`CDS handles these on Mondays, Wednesdays and Fridays. Send ${send.today ? 'today before noon' : `by noon on ${dayLabel(send.day)}`} for the next round`} icon={Mail} />
            <CdsSend
              toRequest={toRequest.map((p) => ({ id: p.id, name: p.full_name }))}
              toRemove={toRemove.map((p) => ({ id: p.id, name: p.full_name }))}
              address={setup?.send_to ?? CDS_ADDRESS}
              from={sender()}
              signedBy={profile?.display_name ?? ''}
            />
          </Card>
        )}

        {sent.length > 0 && (
          <Card>
            <CardHead title="Sent from here" sub="The newest 20. The UserIDs and codes are not kept" icon={Send} />
            <ul className="divide-y divide-slate-100">
              {sent.map((e) => {
                const o = outcome(e);
                return (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy-deep">{e.kind === 'request' ? 'Secondary access' : 'Removal'} for {e.names.join(', ')}</p>
                      <p className="mt-0.5 break-words text-xs text-slate-600">
                        {new Date(e.created_at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })} by {team.find((t) => t.user_id === e.sent_by)?.name ?? 'someone no longer on the team'}, from {e.sent_from} to {e.sent_to}
                      </p>
                      {o.label === 'Not sent' && <p className="mt-1 text-xs font-semibold text-red-700">{e.error}. Nothing reached CDS.</p>}
                      {o.label === 'Not confirmed' && <p className="mt-1 text-xs font-semibold text-amber-800">It may have gone. Look in the Sent folder of {e.sent_from} before you send it again.</p>}
                    </div>
                    <Pill tone={o.tone}>{o.label}</Pill>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <Card>
          <CardHead title="Everyone" sub={`${shown.length} ${shown.length === 1 ? 'person' : 'people'}`} icon={KeyRound} />
          <nav aria-label="Filter by CDS status" className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
            {[{ key: undefined, label: 'All', hint: 'everyone' }, ...CDS_STATUSES].map((s) => {
              const on = filter === s.key;
              return (
                <Link
                  key={s.label}
                  href={s.key ? `/dashboard/cds?status=${s.key}` : '/dashboard/cds'}
                  title={s.hint}
                  scroll={false}
                  aria-current={on ? 'page' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${on ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}
                >
                  {s.label} <span className="tabular-nums opacity-70">{s.key ? all.filter((p) => p.status === s.key).length : all.length}</span>
                </Link>
              );
            })}
          </nav>
          {shown.length === 0 ? (
            <div className="p-5"><Empty>Nobody has this status.</Empty></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>{['Name', 'Approved', 'Other agency', 'Requested', 'Granted', 'Status'].map((h) => <th key={h} scope="col" className="px-5 py-2.5 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((p) => {
                    const s = cdsMeta(p.status);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <Link href={`/dashboard/people/${p.id}`} className="font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{p.full_name}</Link>
                          <span className="mt-0.5 block text-xs text-slate-500">{EMPLOYMENT_LABELS[p.employment] ?? p.employment}</span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">{dayLabel(p.approved_on) || 'not set'}</td>
                        <td className="px-5 py-3 text-xs text-slate-600">{p.cds_access?.other_agency ?? ''}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">{dayLabel(p.cds_access?.requested_on)}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">{dayLabel(p.cds_access?.granted_on)}</td>
                        <td className="px-5 py-3"><Pill tone={s.tone}>{s.label}</Pill></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
