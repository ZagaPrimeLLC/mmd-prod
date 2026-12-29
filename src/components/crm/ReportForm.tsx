'use client';

import { useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
import { saveReport } from '@/app/(dashboard)/dashboard/reports/actions';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';
import type { Report } from '@/lib/crm/documents';

export default function ReportForm({ day, report }: { day: string; report: Report | null }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => { const r = await saveReport(fd); setResult(r.ok ? { ok: true, text: 'Saved' } : { ok: false, text: r.error }); });
      }}
      className="space-y-4 p-5"
    >
      <input type="hidden" name="day" value={day} />
      {([['done', 'What got done', 3, true], ['stuck', 'What is stuck, and who can help', 2, false], ['next', 'What is next', 2, false]] as const).map(([k, label, rows, need]) => (
        <div key={k}>
          <label htmlFor={`r-${k}`} className={LABEL}>{label}</label>
          <textarea id={`r-${k}`} name={k} rows={rows} required={need} maxLength={2000} defaultValue={report?.[k] ?? ''} className={FIELD} />
        </div>
      ))}
      <p className="text-xs text-slate-600">No client names and no health details. The whole office reads this.</p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>{pending && <Loader2 className="h-4 w-4 animate-spin" />}{report ? 'Save changes' : 'Send my report'}</button>
        <Saved result={result} />
      </div>
    </form>
  );
}
