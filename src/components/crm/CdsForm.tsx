'use client';

import { useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
import { saveCds } from '@/app/(dashboard)/dashboard/people/actions';
import type { CdsAccess } from '@/lib/crm/cds';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';

export default function CdsForm({ employeeId, access }: { employeeId: string; access: CdsAccess | null }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          const r = await saveCds(employeeId, fd);
          setResult(r.ok ? { ok: true, text: ['Saved.', r.message].filter(Boolean).join(' ') } : { ok: false, text: r.error });
        });
      }}
      className="space-y-4 p-5"
    >
      <div>
        <label htmlFor="c-login" className={LABEL}>CDS login from another agency?</label>
        <select id="c-login" name="prior_login" defaultValue={access?.prior_login ?? ''} className={FIELD}>
          <option value="">Not asked yet</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
          <option value="not_sure">Not sure</option>
        </select>
      </div>
      <div>
        <label htmlFor="c-agency" className={LABEL}>Which agency</label>
        <input id="c-agency" name="other_agency" maxLength={120} defaultValue={access?.other_agency ?? ''} className={FIELD} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
        <div>
          <label htmlFor="c-req" className={LABEL}>Secondary access requested</label>
          <input id="c-req" name="requested_on" type="date" defaultValue={access?.requested_on ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="c-grant" className={LABEL}>Secondary access granted</label>
          <input id="c-grant" name="granted_on" type="date" defaultValue={access?.granted_on ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="c-remove" className={LABEL}>Removal requested</label>
          <input id="c-remove" name="removal_requested_on" type="date" defaultValue={access?.removal_requested_on ?? ''} className={FIELD} />
        </div>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        Never add their CDS UserID or verification code here. Both hold the last four digits of their Social Security number.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save CDS access
        </button>
        <Saved result={result} />
      </div>
    </form>
  );
}
