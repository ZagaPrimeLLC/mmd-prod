import { startOver } from './actions';

export default function TestCopyBanner() {
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-gold px-5 py-3 text-sm text-navy-deep sm:px-8">
      <p className="max-w-3xl">
        <strong>Test copy.</strong> The visits here are made up, except yours: open{' '}
        <a href="/" target="_blank" className="font-semibold underline">the website</a> in another tab, click around, then look at Live now.
        Nothing reaches the live CRM, and the website&apos;s forms do not send from this copy.
      </p>
      <form action={startOver}>
        <button className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-navy ring-1 ring-navy/20 hover:bg-slate-50">Start over</button>
      </form>
    </div>
  );
}
