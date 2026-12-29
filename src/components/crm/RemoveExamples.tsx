'use client';

import { useState, useTransition } from 'react';
import { removeExamples } from '@/app/(dashboard)/dashboard/people/actions';
import { SECONDARY } from '@/components/crm/form';

export default function RemoveExamples({ count }: { count: number }) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!sure) return <button type="button" onClick={() => setSure(true)} className={SECONDARY}>Remove the examples</button>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => {
          const r = await removeExamples();
          if (!r.ok) setError(r.error);
        })}
        className="rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
      >
        {pending ? 'Removing' : `Yes, remove all ${count}`}
      </button>
      <button type="button" onClick={() => setSure(false)} className={SECONDARY}>Keep them</button>
      {error && <span role="alert" className="text-xs text-red-800">{error}</span>}
    </span>
  );
}
