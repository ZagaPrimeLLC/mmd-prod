import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill } from '@/components/crm/ui';
import { CdsQuick, CopyEmail, RunCheck } from '@/components/crm/CdsActions';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import {
  ALERT_TEXT, CDS_STATUSES, EMPLOYMENT_LABELS, cdsAlert, cdsMeta, cdsStatus, dayLabel, nextSendDay, officeDay,
  type CdsAccess, type CdsStatus, type Employee,
} from '@/lib/crm/cds';
import { Bell, KeyRound, Mail } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CDS access' };

type Row = Employee & { cds_access: CdsAccess | null };

export default async function CdsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase, role }, params] = await Promise.all([getSession(), searchParams]);
  const writes = canWrite(role);
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="CDS access" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include CDS access records.</Notice></div>
      </>
    );
  }

  const { data, error } = await supabase.from('employees').select('*, cds_access(*)').order('full_name');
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

        {writes && toRequest.length + toRemove.length > 0 && (
          <Card>
            <CardHead title="Emails to send" sub="Copy, fill in the blanks from the employee file, and send it from your own mail" icon={Mail} />
            <div className="space-y-4 p-5">
              <p className="text-sm text-slate-700">
                CDS handles these on Mondays, Wednesdays and Fridays. Send {send.today ? 'today before noon' : `by noon on ${dayLabel(send.day)}`} for the next round. Nothing is sent from here.
              </p>
              {toRequest.length > 0 && <CopyEmail kind="request" people={toRequest.map((p) => ({ id: p.id, name: p.full_name }))} />}
              {toRemove.length > 0 && <CopyEmail kind="removal" people={toRemove.map((p) => ({ id: p.id, name: p.full_name }))} />}
            </div>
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
