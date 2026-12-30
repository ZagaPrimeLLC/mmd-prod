import { Frame, HowCounted, NoAccess, NotLoaded, Panel, Ranked } from '@/components/crm/analytics/parts';
import { Columns, Donut } from '@/components/crm/analytics/charts';
import { getSession } from '@/lib/crm/session';
import { canSeeAnalytics, getReport } from '@/lib/analytics/read';
import { parseRange } from '@/lib/analytics/range';
import { channel, countryName, group, pageName, sourceName, stateName } from '@/lib/analytics/labels';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visitors' };

const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { supabase, role } = await getSession();
  const range = parseRange((await searchParams).range);
  const report = canSeeAnalytics(role) ? await getReport(supabase, range) : null;
  const lead = 'Where visits come from and when. Places are estimates, and nobody is named.';
  if (!report) return <Frame tab="Visitors" range={range.key} lead={lead}>{canSeeAnalytics(role) ? <NotLoaded /> : <NoAccess />}</Frame>;

  const depth = [['1', 'One page'], ['2', 'Two pages'], ['3', 'Three or four'], ['5', 'Five or more']];
  const towns = [...report.towns.map((t) => ({ ...t })), ...(report.small_towns ? [{ k: 'Towns with one or two visits', n: report.small_towns }] : [])];

  return (
    <Frame tab="Visitors" range={range.key} lead={lead}>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="Where they came from" sub="Visits">
          <Ranked rows={group(report.sources, (s) => `${sourceName(s.source)}|${channel(s.source, s.medium)}`, (s) => s.n).slice(0, 10)
            .map(({ k, n }) => ({ k: k.split('|')[0], sub: k.startsWith('Typed') ? undefined : k.split('|')[1], n }))} />
        </Panel>
        <Panel title="When they visit" sub="Visits by hour, New Jersey time">
          <Columns head={['Hour', 'Visits']} ticks={['12 AM', '6 AM', '12 PM', '6 PM', '11 PM']}
            bars={Array.from({ length: 24 }, (_, h) => ({ label: hour(h), n: report.hours[h] ?? 0 }))} />
        </Panel>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel flush title="Towns" sub="Visits, United States"><Ranked rows={towns} /></Panel>
        <Panel flush title="States" sub="Visits"><Ranked rows={report.states.map((s) => ({ k: stateName(s.k), n: s.n }))} /></Panel>
        <Panel flush title="Countries" sub="Visits"><Ranked rows={report.countries.map((c) => ({ k: countryName(c.k), n: c.n }))} /></Panel>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="First page they see" sub="Visits"><Ranked rows={report.landings.map((l) => ({ k: pageName(l.k), n: l.n }))} /></Panel>
        <Panel title="Pages per visit"><Donut center="visits" parts={depth.map(([k, label]) => ({ k: label, n: report.depth[k] ?? 0 }))} /></Panel>
      </div>
      {report.campaigns.length > 0 && (
        <Panel flush title="Campaigns" sub="Visits from links tagged with a campaign name"><Ranked rows={report.campaigns} /></Panel>
      )}
      <HowCounted />
    </Frame>
  );
}
