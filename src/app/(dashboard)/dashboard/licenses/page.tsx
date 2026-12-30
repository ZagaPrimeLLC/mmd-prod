import Link from 'next/link';
import { AlertTriangle, BadgeCheck, Bell, Car, Clock } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill, Stat } from '@/components/crm/ui';
import LicenseBoard, { AddLicense } from '@/components/crm/LicenseBoard';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { EMPLOYMENT_LABELS, dayLabel, officeDay, type Employee } from '@/lib/crm/cds';
import {
  LICENSE_KINDS, LICENSE_TONE, licenseDue, licenseKinds, licenseLabel, licenseRow, licenseState, onStaff, urgency, type License, type LicenseDue,
} from '@/lib/crm/licenses';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Licenses' };

type Row = Employee & { drives: boolean | null; staff_licenses: License[] | null };
const NAME = 'font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy';

function says(d: LicenseDue, today: string): string {
  if (d.state === 'missing') return 'Missing';
  if (d.expires_on === today) return 'Expires today';
  return `${d.state === 'expired' ? 'Expired' : 'Expires'} ${dayLabel(d.expires_on)}`;
}

export default async function LicensesPage({ searchParams }: { searchParams: Promise<{ person?: string | string[]; kind?: string | string[] }> }) {
  const asked = await searchParams;
  const { supabase, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Licenses" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include staff licenses.</Notice></div>
      </>
    );
  }
  const writes = canWrite(role);
  const { data, error } = await supabase.from('employees').select('*, staff_licenses(*)').order('full_name');
  const today = officeDay();
  const staff = ((data ?? []) as unknown as Row[]).filter((p) => onStaff(p, today));
  const due = staff
    .flatMap((p) => licenseDue(p, p.staff_licenses ?? [], today).map((d) => ({ ...d, person: p })))
    .sort((a, b) => urgency(a.state) - urgency(b.state) || (a.expires_on ?? '').localeCompare(b.expires_on ?? '') || a.person.full_name.localeCompare(b.person.full_name));
  const count = (...states: string[]) => due.filter((d) => states.includes(d.state)).length;
  const rows = staff.flatMap((p) => (p.staff_licenses ?? []).map((r) => licenseRow(p, r, today))).sort((a, b) => a.expires_on.localeCompare(b.expires_on) || a.who.localeCompare(b.who));
  const names = licenseKinds(rows).slice(LICENSE_KINDS.length);
  const people = staff.map((p) => ({ id: p.id, name: p.full_name, drives: p.drives ?? null }));
  const person = people.find((p) => p.id === asked.person)?.id;
  const kind = LICENSE_KINDS.find((k) => k.key === asked.kind)?.key;
  const notAsked = staff.filter((p) => p.drives === null || p.drives === undefined);

  return (
    <>
      <PageHeader
        title="Licenses"
        lead="CPR, driver’s licenses, insurance and registration: who is in date, and what runs out next. Dates only. Numbers and copies stay in the employee file."
      />
      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">The list could not be loaded: {error.message}</Notice>}

        {/* The key opens a fresh form when a link names someone else. */}
        {writes && <AddLicense key={`${person}-${kind}`} people={people} names={names} person={person} kind={kind} today={today} />}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={AlertTriangle} label="Expired" value={count('expired')} tone="alert" />
          <Stat icon={AlertTriangle} label="Missing" value={count('missing')} sub="needed, no date recorded" tone="alert" />
          <Stat icon={Clock} label="Within 30 days" value={count('week', 'month')} />
          <Stat icon={Clock} label="31 to 60 days" value={count('soon')} />
        </section>

        <Card>
          <CardHead title="Needs attention" sub="A reminder goes to the bell at 60, 30 and 7 days, and when something runs out" icon={Bell} />
          {due.length === 0 ? (
            <div className="p-5"><Empty>Everything recorded is in date.</Empty></div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {due.map((d) => (
                <li key={`${d.person.id}-${d.kind}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3.5">
                  <div className="min-w-0">
                    <Link href={`/dashboard/people/${d.person.id}#licenses`} className={`text-sm ${NAME}`}>{d.person.full_name}</Link>
                    <p className="mt-0.5 text-sm text-slate-700">{licenseLabel(d.kind)}</p>
                  </div>
                  <span className="flex flex-wrap items-center gap-3">
                    <Pill tone={LICENSE_TONE[d.state]}>{says(d, today)}</Pill>
                    {writes && d.state === 'missing' && <Link href={`/dashboard/licenses?person=${d.person.id}&kind=${d.kind}#add`} className="text-xs font-semibold text-navy underline underline-offset-2" aria-label={`Add ${licenseLabel(d.kind)} for ${d.person.full_name}`}>Add it</Link>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <LicenseBoard rows={rows} people={people} names={names} canWrite={writes} today={today} />

        {writes && notAsked.length > 0 && (
          <Card>
            <CardHead title="Do they drive for work?" sub={`${notAsked.length} not asked yet. Only people who drive need a license, insurance and registration on file`} icon={Car} />
            <ul className="flex flex-wrap gap-x-5 gap-y-2 p-5 text-sm">
              {notAsked.map((p) => <li key={p.id}><Link href={`/dashboard/people/${p.id}#licenses`} className={NAME}>{p.full_name}</Link></li>)}
            </ul>
          </Card>
        )}

        <Card>
          <CardHead title="Everyone" sub={`${staff.length} ${staff.length === 1 ? 'person' : 'people'} on staff`} icon={BadgeCheck} />
          {staff.length === 0 ? (
            <div className="p-5"><Empty>Nobody is on the staff list yet.</Empty></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>{['Name', ...LICENSE_KINDS.map((k) => k.short), ...(names.length ? ['Other'] : [])].map((h) => <th key={h} scope="col" className="px-5 py-2.5 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staff.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <th scope="row" className="px-5 py-3 text-left font-normal">
                        <Link href={`/dashboard/people/${p.id}#licenses`} className={NAME}>{p.full_name}</Link>
                        <span className="mt-0.5 block text-xs text-slate-500">{EMPLOYMENT_LABELS[p.employment] ?? p.employment}</span>
                      </th>
                      {LICENSE_KINDS.map((k) => {
                        const row = (p.staff_licenses ?? []).find((r) => r.kind === k.key);
                        const state = licenseState(p, k.key, row, today);
                        return (
                          <td key={k.key} className="whitespace-nowrap px-5 py-3 text-xs">
                            {state === 'not_needed'
                              ? <span className="text-slate-500">{k.driving && p.drives !== false ? 'Not asked' : k.key === 'cpr' ? 'Not yet' : 'Not needed'}</span>
                              : <Pill tone={LICENSE_TONE[state]}>{state === 'missing' ? 'Missing' : state === 'expired' ? `Expired ${dayLabel(row!.expires_on)}` : dayLabel(row!.expires_on)}</Pill>}
                          </td>
                        );
                      })}
                      {names.length > 0 && (
                        <td className="px-5 py-3 text-xs">
                          <span className="flex flex-wrap gap-1.5">
                            {rows.filter((r) => r.employee_id === p.id && names.includes(r.kind)).map((r) => <Pill key={r.kind} tone={r.tone}>{r.kind}</Pill>)}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
