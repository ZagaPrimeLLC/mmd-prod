import Link from 'next/link';
import { Download } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import PrintButton from '@/components/crm/PrintButton';
import { Card, CardHead, Empty, Notice, Pill } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { EMPLOYMENT_LABELS, dayLabel, officeDay } from '@/lib/crm/cds';
import { loadAudit, type Audited } from '@/lib/crm/audit-data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit pack' };

const GAP = 'bg-red-100 text-red-800 ring-red-200';
const GOOD = 'bg-emerald-100 text-emerald-800 ring-emerald-200';

function Pack({ person, lines, gaps }: Audited) {
  const parts = [...new Set(lines.map((l) => l.part))];
  return (
    <Card className="break-before-page first:break-before-auto print:border-0 print:shadow-none">
      <CardHead title={person.full_name} sub={`${person.job_title || 'Job title not set'}, ${EMPLOYMENT_LABELS[person.employment] ?? person.employment}. ${gaps ? `${gaps} missing or out of date` : 'Nothing missing'}`} />
      <div className="space-y-5 p-5">
        {parts.map((part) => (
          <section key={part} className="break-inside-avoid-page">
            <h3 className="text-xs font-bold text-slate-700">{part}</h3>
            <dl className="mt-1.5 divide-y divide-slate-100 text-sm">
              {lines.filter((l) => l.part === part).map((l) => (
                <div key={l.item} className="flex justify-between gap-6 py-1.5">
                  <dt className="text-slate-700">{l.item}</dt>
                  <dd className={`text-right ${l.gap ? 'font-semibold text-red-800' : 'text-slate-900'}`}>{l.says}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Card>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ who?: string; left?: string }> }) {
  const { who, left } = await searchParams;
  const { supabase, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Audit pack" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include the audit pack.</Notice></div>
      </>
    );
  }
  const withLeft = left === '1';
  const { list, error } = await loadAudit(supabase, withLeft);
  const today = officeDay();
  const shown = who === 'all' ? list : list.filter((a) => a.person.id === who);
  const q = withLeft ? '&left=1' : '';

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Audit pack"
          lead="Each person’s record in the order a reviewer asks for it, with what is missing marked. Open one person or everyone, then print it."
          actions={shown.length > 0 ? <PrintButton /> : (
            <a href={`/api/audit${withLeft ? '?left=1' : ''}`} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy ring-1 ring-slate-300 hover:bg-slate-50"><Download className="h-4 w-4" /> Spreadsheet</a>
          )}
        />
      </div>
      <div className="space-y-6 p-5 sm:p-8 print:p-0">
        {error && <Notice tone="warn">Some records could not be loaded: {error}</Notice>}
        {shown.length > 0 ? (
          <>
            <Link href={`/dashboard/audit${withLeft ? '?left=1' : ''}`} className="text-xs font-semibold text-navy underline print:hidden">Back to the list</Link>
            <p className="hidden text-sm print:block">MMD Community Care, staff records as of {dayLabel(today)}</p>
            {shown.map((a) => <Pack key={a.person.id} {...a} />)}
          </>
        ) : (
          <Card>
            <CardHead title={withLeft ? 'Everyone, with those who left' : 'Staff'} sub={`${list.filter((a) => a.gaps === 0).length} of ${list.length} with nothing missing`}
              action={list.length > 0 ? <Link href={`/dashboard/audit?who=all${q}`} className="shrink-0 text-xs font-semibold text-navy underline">Open everyone</Link> : undefined} />
            {list.length === 0 ? <div className="p-5"><Empty>Nobody is on the staff list.</Empty></div> : (
              <ul className="divide-y divide-slate-100">
                {[...list].sort((a, b) => b.gaps - a.gaps).map(({ person, gaps }) => (
                  <li key={person.id} className="flex items-center justify-between gap-6 px-5 py-3.5">
                    <Link href={`/dashboard/audit?who=${person.id}${q}`} className="text-sm font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{person.full_name}</Link>
                    {person.employment === 'inactive' ? <Pill>Left MMD</Pill> : <Pill tone={gaps ? GAP : GOOD}>{gaps ? `${gaps} missing` : 'Nothing missing'}</Pill>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        <p className="text-xs leading-relaxed text-slate-600">
          Not kept in the CRM, so add these from the employee file: background check and Central Registry results, health records, references, and copies of licenses and certificates.
        </p>
        {shown.length === 0 && <Link href={withLeft ? '/dashboard/audit' : '/dashboard/audit?left=1'} className="text-xs font-semibold text-navy underline">{withLeft ? 'Hide people who left' : 'Include people who left'}</Link>}
      </div>
    </>
  );
}
