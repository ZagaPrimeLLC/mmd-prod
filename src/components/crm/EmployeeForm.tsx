'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { saveEmployee } from '@/app/(dashboard)/dashboard/people/actions';
import { EMPLOYMENT, EMPLOYMENT_LABELS, STEPS, type Employee } from '@/lib/crm/cds';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';

export type TeamMember = { user_id: string; name: string };

/** The application a new member of staff came from. */
export type Hire = { id: string; full_name: string; email: string | null; phone: string | null; job_title: string | null };

export default function EmployeeForm({ person, team, from, packs = [], today }: { person: Employee | null; team: TeamMember[]; from?: Hire; packs?: { id: string; name: string }[]; today?: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [employment, setEmployment] = useState(person?.employment ?? 'onboarding');
  const router = useRouter();

  return (
    <form
      // onSubmit, not action: a form action clears every field, even when the save is refused.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          const r = await saveEmployee(person?.id ?? null, fd);
          if (!r.ok) setResult({ ok: false, text: r.error });
          else if (!person) router.push(r.pack ? `/dashboard/onboarding/${r.pack}` : `/dashboard/people/${r.id}`);
          else setResult({ ok: true, text: 'Saved' });
        });
      }}
      className="space-y-4 p-5"
    >
      {from && <input type="hidden" name="application_id" value={from.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="e-name" className={LABEL}>Full name</label>
          <input id="e-name" name="full_name" required maxLength={120} defaultValue={person?.full_name ?? from?.full_name} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-title" className={LABEL}>Job title</label>
          <input id="e-title" name="job_title" required maxLength={120} defaultValue={person?.job_title ?? from?.job_title ?? 'Direct Support Professional'} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-email" className={LABEL}>Email</label>
          <input id="e-email" name="email" type="email" autoComplete="off" defaultValue={person?.email ?? from?.email ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-phone" className={LABEL}>Mobile</label>
          <input id="e-phone" name="phone" type="tel" autoComplete="off" defaultValue={person?.phone ?? from?.phone ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-status" className={LABEL}>Status</label>
          <select id="e-status" name="employment" value={employment} onChange={(e) => setEmployment(e.target.value)} className={FIELD}>
            {EMPLOYMENT.map((k) => <option key={k} value={k}>{EMPLOYMENT_LABELS[k]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="e-approved" className={LABEL}>Approved on</label>
          <input id="e-approved" name="approved_on" type="date" defaultValue={person?.approved_on ?? (from && today) ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-start" className={LABEL}>Start date</label>
          <input id="e-start" name="start_date" type="date" defaultValue={person?.start_date ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-end" className={LABEL}>Last day{employment === 'inactive' ? '' : ' (if leaving)'}</label>
          <input id="e-end" name="ended_on" type="date" required={employment === 'inactive'} defaultValue={person?.ended_on ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor="e-step" className={LABEL}>Step they are on</label>
          <select id="e-step" name="step" defaultValue={person?.step ?? (from ? 'approved' : '')} className={FIELD}>
            <option value="">Not set</option>
            {STEPS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="e-owner" className={LABEL}>Who owns the next step</label>
          <select id="e-owner" name="step_owner_id" defaultValue={person?.step_owner_id ?? ''} className={FIELD}>
            <option value="">Nobody yet</option>
            {team.map((t) => <option key={t.user_id} value={t.user_id}>{t.name}</option>)}
          </select>
        </div>
      </div>
      {!person && packs.length > 0 && (
        <div>
          <label htmlFor="e-pack" className={LABEL}>Onboarding pack</label>
          <select id="e-pack" name="workflow_id" defaultValue={from ? packs[0].id : ''} className={FIELD}>
            <option value="">No pack for now</option>
            {packs.map((w) => <option key={w.id} value={w.id}>Prepare {w.name}</option>)}
          </select>
          <p className="mt-1.5 text-xs text-slate-600">It is prepared for you to read. Nothing goes to them until you send it.</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          {person ? 'Save details' : 'Add to the staff list'}
        </button>
        <Saved result={result} />
      </div>
    </form>
  );
}
