'use client';

import { useState, useTransition } from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { quickCds, runCdsCheck, type QuickAction } from '@/app/(dashboard)/dashboard/people/actions';
import { cdsEmail, checkSummary, type CdsAlertKind } from '@/lib/crm/cds';
import { SECONDARY } from '@/components/crm/form';

const CHOICES: Record<CdsAlertKind, { action: QuickAction; label: string }[]> = {
  check:  [{ action: 'has_login', label: 'Has a login' }, { action: 'no_login', label: 'No login' }],
  send:   [{ action: 'requested', label: 'Request sent today' }],
  chase:  [{ action: 'granted', label: 'Access granted' }, { action: 'requested', label: 'Asked again today' }],
  remove: [{ action: 'removal_requested', label: 'Removal requested today' }],
};

export function CdsQuick({ id, name, kind }: { id: string; name: string; kind: CdsAlertKind }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {CHOICES[kind].map((c) => (
        <button
          key={c.action}
          type="button"
          disabled={pending}
          aria-label={`${c.label}: ${name}`}
          onClick={() => start(async () => {
            const r = await quickCds([id], c.action);
            setError(r.ok ? null : r.error);
          })}
          className={SECONDARY}
        >
          {c.label}
        </button>
      ))}
      {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </div>
  );
}

export function CopyEmail({ kind, people }: { kind: 'request' | 'removal'; people: { id: string; name: string }[] }) {
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const text = cdsEmail(kind, people.map((p) => p.name));
  return (
    <div className="rounded-lg ring-1 ring-slate-200">
      <pre className="overflow-x-auto whitespace-pre-wrap px-4 py-3 font-sans text-sm leading-relaxed text-slate-800">{text}</pre>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3">
        <button
          type="button"
          className={SECONDARY}
          onClick={async () => {
            try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
            catch { setError('Copy did not work here. Select the text and copy it.'); }
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy the email'}
        </button>
        <button
          type="button"
          disabled={pending}
          className={SECONDARY}
          onClick={() => start(async () => {
            const r = await quickCds(people.map((p) => p.id), kind === 'request' ? 'requested' : 'removal_requested');
            setError(r.ok ? null : r.error);
          })}
        >
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          I sent it, mark {people.length === 1 ? 'this person' : `all ${people.length}`} as {kind === 'request' ? 'requested' : 'removal requested'}
        </button>
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      </div>
    </div>
  );
}

/** After a check, the line is written from the list on the page, so the two cannot disagree. */
export function RunCheck({ due, late }: { due: number; late: number }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ card: boolean } | { error: string } | null>(null);
  const error = result && 'error' in result ? result.error : null;
  const idle = process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1' ? 'On the live CRM it runs every morning.' : 'It runs by itself every morning.';
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        disabled={pending}
        className={SECONDARY}
        onClick={() => start(async () => {
          const r = await runCdsCheck();
          setResult(r.ok ? { card: !!r.card } : { error: r.error });
        })}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${pending ? 'animate-spin' : ''}`} /> Run the daily check now
      </button>
      <p role="status" className={`max-w-xs text-xs sm:text-right ${error ? 'text-red-700' : 'text-slate-600'}`}>
        {error ?? (result && 'card' in result ? checkSummary(due, late, result.card) : idle)}
      </p>
    </div>
  );
}
