'use client';

import { useState, useTransition } from 'react';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { saveTraining } from '@/app/(dashboard)/dashboard/people/actions';
import { dayLabel } from '@/lib/crm/cds';
import { Pill } from '@/components/crm/ui';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';

export type Training = {
  id: string; name: string; provider: string | null; status: string; completed_on: string | null; expires_on: string | null;
};

const TONE: Record<string, string> = {
  assigned:    'bg-slate-100 text-slate-700 ring-slate-200',
  in_progress: 'bg-sky-100 text-sky-800 ring-sky-200',
  complete:    'bg-emerald-100 text-emerald-800 ring-emerald-200',
  expired:     'bg-red-100 text-red-800 ring-red-200',
};

function TrainingForm({ employeeId, row, done }: { employeeId: string; row: Training | null; done: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const id = row?.id ?? 'new';
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          const r = await saveTraining(employeeId, row?.id ?? null, fd);
          if (r.ok) done(); else setError(r.error);
        });
      }}
      className="space-y-4 bg-slate-50 px-5 py-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`t-name-${id}`} className={LABEL}>Training</label>
          <input id={`t-name-${id}`} name="name" required maxLength={160} defaultValue={row?.name} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`t-prov-${id}`} className={LABEL}>Provider</label>
          <input id={`t-prov-${id}`} name="provider" maxLength={120} defaultValue={row?.provider ?? ''} className={FIELD} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`t-stat-${id}`} className={LABEL}>Status</label>
          <select id={`t-stat-${id}`} name="status" defaultValue={row?.status ?? 'assigned'} className={FIELD}>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In progress</option>
            <option value="complete">Complete</option>
            <option value="expired">Expired</option>
          </select>
        </div>
        <div>
          <label htmlFor={`t-done-${id}`} className={LABEL}>Completed on</label>
          <input id={`t-done-${id}`} name="completed_on" type="date" defaultValue={row?.completed_on ?? ''} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`t-exp-${id}`} className={LABEL}>Expires on</label>
          <input id={`t-exp-${id}`} name="expires_on" type="date" defaultValue={row?.expires_on ?? ''} className={FIELD} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save training
        </button>
        <button type="button" onClick={done} className={SECONDARY}>Cancel</button>
        <Saved result={error ? { ok: false, text: error } : null} />
      </div>
    </form>
  );
}

export default function TrainingRecords({
  employeeId, rows, canWrite, today,
}: { employeeId: string; rows: Training[]; canWrite: boolean; today: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div>
      {rows.length === 0 && open !== 'new' && <p className="px-5 py-6 text-sm text-slate-500">No training recorded yet.</p>}
      <ul className="divide-y divide-slate-100">
        {rows.map((t) => {
          const gone = !!t.expires_on && t.expires_on < today;
          return (
            <li key={t.id}>
              {open === t.id ? (
                <TrainingForm employeeId={employeeId} row={t} done={() => setOpen(null)} />
              ) : (
                <div className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-navy-deep">{t.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[t.provider, t.completed_on && `completed ${dayLabel(t.completed_on)}`].filter(Boolean).join(' · ') || 'Not completed yet'}
                      {t.expires_on && <span className={gone ? 'font-bold text-red-600' : ''}> · {gone ? 'expired' : 'expires'} {dayLabel(t.expires_on)}</span>}
                    </p>
                  </div>
                  <Pill tone={TONE[gone ? 'expired' : t.status] ?? ''}>{(gone ? 'expired' : t.status).replace('_', ' ')}</Pill>
                  {canWrite && (
                    <button type="button" onClick={() => setOpen(t.id)} className={SECONDARY} aria-label={`Edit ${t.name}`}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <div className="border-t border-slate-100">
          {open === 'new' ? (
            <TrainingForm employeeId={employeeId} row={null} done={() => setOpen(null)} />
          ) : (
            <div className="px-5 py-3">
              <button type="button" onClick={() => setOpen('new')} className={SECONDARY}><Plus className="h-3.5 w-3.5" /> Add training</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
