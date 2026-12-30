import { Frame, Figure, HowCounted, NoAccess, NotLoaded, Panel, Ranked } from '@/components/crm/analytics/parts';
import { Donut, Trend } from '@/components/crm/analytics/charts';
import { getSession } from '@/lib/crm/session';
import { canSeeAnalytics, getReport } from '@/lib/analytics/read';
import { TZ, duration, parseRange, pct, series } from '@/lib/analytics/range';
import { CHANNELS, DEVICE_NAME, channel, group, pageName } from '@/lib/analytics/labels';
import { Notice } from '@/components/crm/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Website analytics' };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { supabase, role } = await getSession();
  const range = parseRange((await searchParams).range);
  const report = canSeeAnalytics(role) ? await getReport(supabase, range) : null;
  const lead = 'Who finds the website, how they got there and what they do next. Counts only, never names.';
  if (!report) return <Frame tab="Overview" range={range.key} lead={lead}>{canSeeAnalytics(role) ? <NotLoaded /> : <NoAccess />}</Frame>;

  const { now, before } = report;
  const ways = new Map(group(report.sources, (s) => channel(s.source, s.medium), (s) => s.n).map((g) => [g.k, g.n]));
  const since = report.since ? new Date(report.since) : null;
  // Server component, rendered per request.
  // eslint-disable-next-line react-hooks/purity
  const young = since && Date.now() - since.getTime() < range.days * 864e5;

  return (
    <Frame tab="Overview" range={range.key} lead={lead}>
      {!since && <Notice>Counting has started. The first visit will show here within a few seconds.</Notice>}
      {young && <Notice>Counting began on {since.toLocaleDateString('en-US', { timeZone: TZ, month: 'long', day: 'numeric' })}, so this period is not complete yet.</Notice>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <Figure label="Visits" value={now.visits.toLocaleString()} now={now.visits} before={before.visits} />
        <Figure label="Pages viewed" value={now.views.toLocaleString()} now={now.views} before={before.views} />
        <Figure label="Time per visit" value={duration(now.visits ? now.seconds / now.visits : 0)}
          now={now.visits ? now.seconds / now.visits : 0} before={before.visits ? before.seconds / before.visits : 0} />
        <Figure label="Phone and email taps" value={now.contacts.toLocaleString()} now={now.contacts} before={before.contacts} />
        <Figure label="Requests sent" value={now.requests.toLocaleString()} now={now.requests} before={before.requests}
          note={`${pct(now.requests, now.visits)} of visits, plus ${now.careers.toLocaleString()} job ${now.careers === 1 ? 'application' : 'applications'}`} />
      </div>

      <p className="-mt-3 text-xs text-slate-500">Up and down are against the {range.days} days before.</p>

      <Panel title="Visits over time" sub="Point at the chart, or use the arrow keys, to read each one">
        <Trend points={series(range, report.days)} unit={range.days > 90 ? 'week' : 'day'} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="How visitors arrive">
          <Donut center="visits" parts={CHANNELS.map((k) => ({ k, n: ways.get(k) ?? 0 }))} />
        </Panel>
        <Panel title="What they use">
          <Donut center="visits" parts={['phone', 'computer', 'tablet'].map((k) => ({ k: DEVICE_NAME[k], n: report.devices[k] ?? 0 }))} />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="Most viewed pages" sub="Pages viewed">
          <Ranked rows={report.pages.slice(0, 6).map((p) => ({ k: pageName(p.path), n: p.views }))} />
        </Panel>
        <Panel flush title="Top towns" sub="Visits, estimated">
          <Ranked rows={report.towns.slice(0, 6)} empty="No town has three visits in this period yet." />
        </Panel>
      </div>
      <HowCounted />
    </Frame>
  );
}
