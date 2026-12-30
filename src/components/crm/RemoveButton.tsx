'use client';

import { useState, useTransition } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { SECONDARY } from '@/components/crm/form';

/** Asks once in place before it removes anything. */
export default function RemoveButton({ what, ask, onRemove }: { what: string; ask: string; onRemove: () => Promise<{ ok: true } | { ok: false; error: string }> }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={SECONDARY} aria-label={`Remove ${what}`}>
        <Trash2 className="h-3.5 w-3.5" /> Remove
      </button>
    );
  }
  return (
    <span role="group" aria-label={`Remove ${what}`} className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
      <span role="status">{error ?? ask}</span>
      <button
        type="button" disabled={pending} autoFocus
        onClick={() => start(async () => { const r = await onRemove(); if (!r.ok) setError(r.error); else setAsking(false); })}
        className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
      >
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Yes, remove
      </button>
      <button type="button" disabled={pending} onClick={() => { setAsking(false); setError(null); }} className={SECONDARY}>Keep it</button>
    </span>
  );
}
