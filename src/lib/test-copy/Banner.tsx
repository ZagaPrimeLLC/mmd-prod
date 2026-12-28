import { startOver } from './actions';

export default function TestCopyBanner() {
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-gold px-5 py-3 text-sm text-navy-deep sm:px-8">
      <p className="max-w-3xl">
        <strong>Test copy.</strong> Example people only. Nothing here reaches the live CRM, and your changes stay in this browser.
        Please don&apos;t enter real staff details. The morning check is not scheduled here, so press Run the daily check now to try it.
      </p>
      <form action={startOver}>
        <button className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-navy ring-1 ring-navy/20 hover:bg-slate-50">Start over</button>
      </form>
    </div>
  );
}
