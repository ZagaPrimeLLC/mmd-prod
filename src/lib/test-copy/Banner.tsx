import { startOver } from './actions';

export default function TestCopyBanner() {
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-gold px-5 py-3 text-sm text-navy-deep sm:px-8">
      <p className="max-w-3xl">
        <strong>Test copy, made up people.</strong> To see an alert, open{' '}
        <a href="/contact" target="_blank" className="font-semibold underline">the contact page</a> in another tab, ask for a call,
        then come back and look at the bell. What you do here stays in this browser and never reaches the live CRM.
      </p>
      <form action={startOver}>
        <button className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-navy ring-1 ring-navy/20 hover:bg-slate-50">Start over</button>
      </form>
    </div>
  );
}
