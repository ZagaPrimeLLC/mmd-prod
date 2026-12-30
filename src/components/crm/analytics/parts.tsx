import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import { RANGES, RANGE_KEYS, delta, type RangeKey } from '@/lib/analytics/range';

const TABS = [
  { href: '/dashboard/analytics', label: 'Overview' },
  { href: '/dashboard/analytics/visitors', label: 'Visitors' },
  { href: '/dashboard/analytics/pages', label: 'Pages and clicks' },
  { href: '/dashboard/analytics/live', label: 'Live now' },
] as const;
export type Tab = (typeof TABS)[number]['label'];

/** The heading, tabs and period picker every analytics page shares. The period follows you between tabs. */
export function Frame({ tab, range, lead, children }: { tab: Tab; range?: RangeKey; lead: string; children: React.ReactNode }) {
  const here = TABS.find((t) => t.label === tab)!;
  return (
    <>
      <PageHeader title="Website analytics" lead={lead} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 sm:px-8">
        <nav aria-label="Analytics pages" className="-mb-px flex gap-5 overflow-x-auto">
          {TABS.map((t) => (
            <Link key={t.href} href={range ? `${t.href}?range=${range}` : t.href} aria-current={t === here ? 'page' : undefined}
              className={`whitespace-nowrap border-b-2 py-3 text-sm font-semibold ${t === here ? 'border-gold-deep text-navy-deep' : 'border-transparent text-slate-600 hover:text-navy-deep'}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        {range && (
          <nav aria-label="Period" className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1 sm:mb-0">
            {RANGE_KEYS.map((k) => (
              <Link key={k} href={`${here.href}?range=${k}`} aria-current={k === range ? 'true' : undefined}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${k === range ? 'bg-white text-navy-deep shadow-sm' : 'text-slate-600 hover:text-navy-deep'}`}>
                {RANGES[k].replace('Last ', '')}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="space-y-6 p-5 sm:p-8">{children}</div>
    </>
  );
}

export const NoAccess = () => <Notice>Website analytics are for administrators, operations and leadership.</Notice>;
export const NotLoaded = () => <Notice tone="warn">The counts could not be loaded. This does not mean nobody visited. Try again in a moment.</Notice>;

/** A headline number with the change against the period before. */
export function Figure({ label, value, note, now, before }: { label: string; value: string; note?: string; now?: number; before?: number }) {
  const d = now === undefined || before === undefined ? null : delta(now, before);
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 last:odd:col-span-2 sm:px-5 sm:py-4 xl:last:odd:col-span-1">
      <p className="text-xs font-semibold text-slate-600">{label}</p>
      <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-navy-deep">{value}</p>
      {d && (
        <p className={`mt-1 text-xs font-medium ${d.dir === 'up' ? 'text-emerald-700' : d.dir === 'down' ? 'text-red-700' : 'text-slate-500'}`}>
          {d.dir === 'up' ? '▲ ' : d.dir === 'down' ? '▼ ' : ''}{d.text}
        </p>
      )}
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

/** Ranked rows with a bar for size. */
export function Ranked({ rows, empty = 'Nothing counted in this period yet.' }: { rows: { k: string; n: number; sub?: string }[]; empty?: string }) {
  if (!rows.length) return <p className="px-5 py-6 text-sm text-slate-500">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-3 px-5 py-4">
      {rows.map((r) => (
        <li key={`${r.k}|${r.sub ?? ''}`} className="text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 truncate font-medium text-navy-deep">{r.k}{r.sub && <span className="ml-2 text-xs font-normal text-slate-500">{r.sub}</span>}</span>
            <span className="shrink-0 tabular-nums text-slate-700">{r.n.toLocaleString()}</span>
          </div>
          <div aria-hidden className="mt-1.5 h-2 rounded-r bg-slate-100"><div className="h-2 rounded-r bg-[#2f5fd0]" style={{ width: `${(r.n / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function Panel({ title, sub, children, flush = false, className }: { title: string; sub?: string; children: React.ReactNode; flush?: boolean; className?: string }) {
  return (
    <Card className={className}>
      <CardHead title={title} sub={sub} />
      {flush ? children : <div className="px-5 py-4">{children}</div>}
    </Card>
  );
}

export function HowCounted() {
  const items: [string, string][] = [
    ['Visit', 'One browser tab, until it has been quiet for 30 minutes. The same person coming back later counts as a new visit, so this is not a count of people.'],
    ['Who it was', 'Never recorded. No name, internet address or cookie is kept, and a visit is never matched to a form someone sent.'],
    ['Town and state', 'An estimate from the visitor’s internet provider. Towns with one or two visits are grouped together.'],
    ['Requests', 'Contact forms, assistant messages and bookings saved in the Inbox in the same period.'],
    ['Not counted', 'The MMD team, once signed in on that browser, known robots, and anyone whose browser asks not to be tracked.'],
    ['Time', 'Seconds the page was on screen while the visitor was moving, scrolling or typing.'],
  ];
  return (
    <details className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-navy-deep">How these numbers are counted</summary>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2">
        {items.map(([t, d]) => <div key={t}><dt className="font-semibold text-slate-800">{t}</dt><dd className="mt-0.5 text-slate-600">{d}</dd></div>)}
      </dl>
    </details>
  );
}
