'use client';

import { useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
import { saveLicenses } from '@/app/(dashboard)/dashboard/people/actions';
import { LICENSE_KINDS, LICENSE_TONE, licenseState, type License, type LicensePerson, type LicenseState } from '@/lib/crm/licenses';
import { Pill } from '@/components/crm/ui';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';

const SAYS: Record<LicenseState, string> = {
  missing: 'Missing', expired: 'Expired', week: 'Within 7 days', month: 'Within 30 days', soon: 'Within 60 days', good: 'In date', not_needed: 'Optional',
};

export default function LicenseForm({ person, rows, today }: { person: LicensePerson; rows: License[]; today: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [drives, setDrives] = useState(person.drives === null || person.drives === undefined ? '' : person.drives ? 'yes' : 'no');
  const kinds = LICENSE_KINDS.filter((k) => !k.driving || drives === 'yes');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          const r = await saveLicenses(person.id, fd);
          setResult(r.ok ? { ok: true, text: ['Saved.', r.message].filter(Boolean).join(' ') } : { ok: false, text: r.error });
        });
      }}
      className="space-y-5 p-5"
    >
      <div className="sm:w-1/2">
        <label htmlFor="l-drives" className={LABEL}>Do they drive for work?</label>
        <select id="l-drives" name="drives" value={drives} onChange={(e) => setDrives(e.target.value)} className={FIELD}>
          <option value="">Not asked yet</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      </div>
      <ul className="divide-y divide-slate-100 border-y border-slate-100">
        {kinds.map((k) => {
          const row = rows.find((r) => r.kind === k.key);
          const state = licenseState({ ...person, drives: drives === 'yes' }, k.key, row, today);
          return (
            <li key={k.key} className="grid gap-3 py-4 sm:grid-cols-[1fr_1fr_1fr] sm:items-end">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-deep sm:pb-2.5">
                {k.label} <Pill tone={LICENSE_TONE[state]}>{k.key === 'cpr' && state === 'not_needed' ? 'Due before working alone' : SAYS[state]}</Pill>
              </p>
              <div>
                <label htmlFor={`l-${k.key}-e`} className={LABEL}>Expires on<span className="sr-only">, {k.label}</span></label>
                <input key={row?.expires_on ?? ''} id={`l-${k.key}-e`} name={`${k.key}_expires`} type="date" defaultValue={row?.expires_on ?? ''} className={FIELD} />
              </div>
              <div>
                <label htmlFor={`l-${k.key}-c`} className={LABEL}>Seen by the office on<span className="sr-only">, {k.label}</span></label>
                <input key={`seen ${row?.checked_on ?? ''}`} id={`l-${k.key}-c`} name={`${k.key}_checked`} type="date" max={today} defaultValue={row?.checked_on ?? ''} className={FIELD} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save licenses
        </button>
        <Saved result={result} />
      </div>
    </form>
  );
}
