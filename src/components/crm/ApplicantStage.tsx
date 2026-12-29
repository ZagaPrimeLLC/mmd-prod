'use client';

import { useState, useTransition } from 'react';
import { setApplicantStage } from '@/app/(dashboard)/dashboard/follow-ups/actions';
import { STAGES } from '@/lib/pipeline';

/** Moves an applicant to another column. */
export default function ApplicantStage({ id, name, stage }: { id: string; name: string; stage: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3">
      <select
        aria-label={`Stage for ${name}`}
        value={stage}
        disabled={pending}
        onChange={(e) => {
          const to = e.target.value;
          setError(null);
          start(async () => { const r = await setApplicantStage(id, to); if (!r.ok) setError(r.error); });
        }}
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium disabled:opacity-60"
      >
        {STAGES.map((s) => <option key={s.key} value={s.key}>{s.key === stage ? s.label : `Move to ${s.label}`}</option>)}
      </select>
      {error && <p role="alert" className="mt-1 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
