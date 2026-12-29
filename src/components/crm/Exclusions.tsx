'use client';

import { useState, useTransition } from 'react';
import { ExternalLink, Loader2, X } from 'lucide-react';
import { addOther, recordCheck, recordRest, retireOther, type Result } from '@/app/(dashboard)/dashboard/exclusions/actions';
import { SOURCES, type Check, type Checked } from '@/lib/crm/exclusions';
import { dayLabel } from '@/lib/crm/cds';
import { Card, CardHead, Empty } from '@/components/crm/ui';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';

export default function Exclusions({ people, checks, canWrite, team }: { people: Checked[]; checks: Check[]; canWrite: boolean; team: Record<string, string> }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<Result>, after?: () => void) => {
    setResult(null);
    start(async () => { const r = await fn(); setResult(r.ok ? { ok: true, text: r.note } : { ok: false, text: r.error }); if (r.ok) after?.(); });
  };
  const at = new Map(checks.map((c) => [`${c.source}|${c.employee_id ?? c.other_id}`, c]));

  return (
    <>
      <div aria-live="polite" className="flex min-h-5 items-center gap-2">{pending && <Loader2 className="h-4 w-4 animate-spin text-slate-500" />}<Saved result={result} /></div>
      <Card>
        <CardHead title="The five lists" sub="Search every name on each list, then record it" />
        <ul className="divide-y divide-slate-100">
          {SOURCES.map((s) => {
            const left = people.filter((p) => !at.has(`${s.key}|${p.id}`)).length;
            return (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-0">
                  {s.url
                    ? <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy underline underline-offset-2">{s.label} <ExternalLink className="h-3.5 w-3.5" /></a>
                    : <p className="text-sm font-semibold text-navy-deep">{s.label}</p>}
                  <p className="mt-0.5 text-xs text-slate-600">{s.by}{s.url ? '' : '. The way in is in the guide below'}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xs font-semibold tabular-nums text-slate-700">{people.length - left} of {people.length} done</span>
                  {canWrite && left > 0 && (
                    <button type="button" disabled={pending}
                      onClick={() => { if (confirm(`Record ${left} ${left === 1 ? 'person' : 'people'} as clear on ${s.label}? Only do this once you have searched for each of them.`)) run(() => recordRest(s.key)); }}
                      className="rounded-lg border border-navy px-3 py-1.5 text-xs font-bold text-navy hover:bg-slate-50 disabled:opacity-60">
                      I searched, the rest are clear
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card>
        <CardHead title="Person by person" sub="Use this for a possible match, or someone hired mid month" />
        {people.length === 0 ? <div className="p-5"><Empty>Nobody was recorded for this month.</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs text-slate-600">
                  <th scope="col" className="px-5 py-2.5 font-semibold">Name</th>
                  {SOURCES.map((s) => <th key={s.key} scope="col" className="px-2 py-2.5 font-semibold">{s.short}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {people.map((p) => (
                  <tr key={p.id}>
                    <th scope="row" className="px-5 py-3 text-left font-medium text-navy-deep">
                      <span className="flex items-center gap-2">{p.name}
                        {p.other && canWrite && (
                          <button type="button" disabled={pending} title="Take off the monthly list" aria-label={`Take ${p.name} off the monthly list`}
                            onClick={() => run(() => retireOther(p.id))} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-3.5 w-3.5" /></button>
                        )}
                      </span>
                      <span className="block text-xs font-normal text-slate-600">{p.what}</span>
                    </th>
                    {SOURCES.map((s) => {
                      const c = at.get(`${s.key}|${p.id}`);
                      const by = c && `${dayLabel(c.checked_on)}${c.checked_by && team[c.checked_by] ? `, ${team[c.checked_by]}` : ''}`;
                      const tone = c?.result === 'match' ? 'border-red-300 bg-red-50 text-red-800' : c ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-white text-slate-600';
                      return (
                        <td key={s.key} className="px-2 py-3" title={by}>
                          <select aria-label={`${p.name}, ${s.label}`} value={c?.result ?? ''} disabled={!canWrite || pending}
                            onChange={(e) => { const v = e.target.value; if (v) run(() => recordCheck(p.id, p.other, s.key, v)); }}
                            className={`w-full rounded-lg border px-2 py-1.5 text-xs font-medium ${tone}`}>
                            {!c && <option value="">Not yet</option>}
                            <option value="clear">Clear</option>
                            <option value="match">Possible match</option>
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canWrite && (
          <form
            onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; run(() => addOther(new FormData(f)), () => f.reset()); }}
            className="grid gap-3 border-t border-slate-100 bg-slate-50 p-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end"
          >
            <div><label htmlFor="xo-name" className={LABEL}>Add a board member or vendor</label><input id="xo-name" name="full_name" required maxLength={120} placeholder="Full name or company" className={FIELD} /></div>
            <div><label htmlFor="xo-kind" className={LABEL}>They are a</label><select id="xo-kind" name="kind" className={FIELD}><option value="board">Board member</option><option value="vendor">Vendor</option></select></div>
            <button type="submit" disabled={pending} className={PRIMARY}>Add</button>
          </form>
        )}
      </Card>
    </>
  );
}
