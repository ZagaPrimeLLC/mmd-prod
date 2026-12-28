export const FIELD = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm';
export const LABEL = 'block text-xs font-semibold text-slate-700';
export const PRIMARY = 'inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-dark disabled:opacity-60';
export const SECONDARY = 'inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-navy ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60';

/** The outcome of a save, announced to screen readers. */
export function Saved({ result }: { result: { ok: boolean; text: string } | null }) {
  return (
    <p role="status" className={`text-sm ${result?.ok ? 'text-emerald-700' : 'text-red-700'}`}>
      {result?.text}
    </p>
  );
}
