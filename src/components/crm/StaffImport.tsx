'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Download, FileSpreadsheet, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { parseCsv } from '@/lib/csv';
import { importStaff, type ImportSummary } from '@/app/(dashboard)/dashboard/people/actions';
import { STAFF_COLUMNS, cleanRow, planColumns, type StaffRow } from '@/lib/crm/staff-import';
import { PRIMARY, SECONDARY } from '@/components/crm/form';

const TEMPLATE = 'data:text/csv;charset=utf-8,' + encodeURIComponent(STAFF_COLUMNS.map((c) => c.label).join(',') + '\r\n');

export default function StaffImport({ today }: { today: string }) {
  const [file, setFile] = useState<{ name: string; headings: string[]; rows: string[][] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [pending, start] = useTransition();

  const plan = useMemo(() => (file ? planColumns(file.headings) : []), [file]);
  // Only recognised columns are ever read out of the file, so nothing else can be sent.
  const rows = useMemo<StaffRow[]>(() => (file?.rows ?? []).map((r) => {
    const row: StaffRow = {};
    plan.forEach((p, i) => { if (p.as && r[i]?.trim()) row[p.as] = r[i].trim(); });
    return row;
  }), [file, plan]);
  const checked = useMemo(() => rows.map((r) => cleanRow(r, today)), [rows, today]);
  const good = rows.filter((_, i) => checked[i].ok);
  const bad = checked.flatMap((c, i) => (c.ok ? [] : [{ row: i + 2, error: c.error }]));
  const hasName = plan.some((p) => p.as === 'full_name');
  const leftOut = plan.filter((p) => !p.as && p.heading);

  async function onFile(f: File | undefined) {
    setFile(null); setError(null); setSummary(null);
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { setError('That file is over 2 MB. A staff list should be far smaller.'); return; }
    if (!/\.csv$/i.test(f.name)) { setError('Save the spreadsheet as CSV first, then choose that file.'); return; }
    const [headings, ...body] = parseCsv(await f.text());
    if (!headings || body.length === 0) { setError('That file has no rows under its headings.'); return; }
    setFile({ name: f.name, headings, rows: body });
  }

  if (summary) {
    return (
      <div className="max-w-2xl rounded-xl border border-emerald-200 bg-emerald-50 p-6">
        <h2 className="text-lg font-bold text-navy-deep">Import finished</h2>
        <p className="mt-2 text-sm text-slate-700">{summary.added} added, {summary.updated} updated, {summary.errors.length} not saved.</p>
        {summary.errors.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-red-800">
            {summary.errors.map((e) => <li key={e.row}>{good[e.row - 1]?.full_name ?? `Person ${e.row}`}: {e.error}</li>)}
          </ul>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/dashboard/people" className={PRIMARY}>See the staff list</Link>
          <button type="button" onClick={() => { setSummary(null); setFile(null); }} className={SECONDARY}>Import another file</button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-bold text-navy-deep">1. Choose the file</h2>
          <input
            id="staff-file" type="file" accept=".csv,text/csv" className="peer sr-only"
            onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
          />
          <label
            htmlFor="staff-file"
            className="mt-4 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 px-4 py-4 hover:border-navy peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-navy"
          >
            {file ? <FileSpreadsheet className="h-5 w-5 text-emerald-600" /> : <Upload className="h-5 w-5 text-steel" />}
            <span className="truncate text-sm text-slate-700">{file ? `${file.name}, ${file.rows.length} rows` : 'Select a CSV file'}</span>
          </label>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        </section>

        {file && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="font-bold text-navy-deep">2. Check it</h2>
            {!hasName ? (
              <p role="alert" className="mt-3 text-sm text-red-800">No column is headed Full name. Rename the name column and choose the file again.</p>
            ) : (
              <>
                {leftOut.length > 0 && (
                  <div className="mt-3 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">
                    <p className="font-semibold">Left out, and not sent anywhere:</p>
                    <ul className="mt-1 list-disc pl-5">
                      {leftOut.map((p, i) => <li key={i}>{p.heading}{p.private ? ' (private, never stored here)' : ''}</li>)}
                    </ul>
                  </div>
                )}
                {bad.length > 0 && (
                  <div role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
                    <p className="font-semibold">{bad.length} {bad.length === 1 ? 'row needs' : 'rows need'} fixing and will be skipped:</p>
                    <ul className="mt-1 list-disc pl-5">{bad.map((b) => <li key={b.row}>Row {b.row}: {b.error}</li>)}</ul>
                  </div>
                )}
                <div className="mt-4 max-h-96 overflow-auto rounded-lg ring-1 ring-slate-200">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600">
                      <tr>{plan.filter((p) => p.as).map((p) => (
                        <th key={p.as} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{STAFF_COLUMNS.find((c) => c.key === p.as)!.label}</th>
                      ))}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, i) => (
                        <tr key={i} className={checked[i].ok ? '' : 'bg-red-50'}>
                          {plan.filter((p) => p.as).map((p) => <td key={p.as} className="whitespace-nowrap px-3 py-2 text-slate-700">{r[p.as!] ?? ''}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  disabled={pending || good.length === 0}
                  onClick={() => start(async () => {
                    setError(null);
                    const r = await importStaff(good);
                    if (r.ok) setSummary(r.summary); else setError(r.error);
                  })}
                  className={`mt-4 ${PRIMARY}`}
                >
                  {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Import {good.length} {good.length === 1 ? 'person' : 'people'}
                </button>
                <p className="mt-2 text-xs text-slate-500">Someone already on the list is updated, not added twice. A blank cell never erases what is already saved.</p>
              </>
            )}
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-navy-deep">Columns to include</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-slate-700">
            {STAFF_COLUMNS.map((c) => <li key={c.key}>{c.label}{c.required && <strong> (required)</strong>}</li>)}
          </ul>
          <a href={TEMPLATE} download="mmd-staff-list.csv" className={`mt-4 ${SECONDARY}`}><Download className="h-3.5 w-3.5" /> Blank template</a>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">Dates look like 12/01/2026. Status is Active, Onboarding or Left. CDS login is Yes, No or Not sure.</p>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 font-bold text-navy-deep"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Keep these out</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Social Security numbers, CDS UserIDs and verification codes, dates of birth, home addresses, health details and anything about clients.
          </p>
        </section>
      </aside>
    </div>
  );
}
