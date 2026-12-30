import { Frame, HowCounted, NoAccess, NotLoaded, Panel, Ranked } from '@/components/crm/analytics/parts';
import { Columns, Donut } from '@/components/crm/analytics/charts';
import { getSession } from '@/lib/crm/session';
import { canSeeAnalytics, getReport } from '@/lib/analytics/read';
import { duration, parseRange, pct } from '@/lib/analytics/range';
import { AREA_NAME, CONTACT_NAME, clickName, pageName } from '@/lib/analytics/labels';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pages and clicks' };

export default async function PagesPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { supabase, role } = await getSession();
  const range = parseRange((await searchParams).range);
  const report = canSeeAnalytics(role) ? await getReport(supabase, range) : null;
  const lead = 'What people open, how long they stay and what they press.';
  if (!report) return <Frame tab="Pages and clicks" range={range.key} lead={lead}>{canSeeAnalytics(role) ? <NotLoaded /> : <NoAccess />}</Frame>;

  return (
    <Frame tab="Pages and clicks" range={range.key} lead={lead}>
      <Panel flush title="Pages">
        {report.pages.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">Nothing counted in this period yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Page</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Views</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Visits</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Time per view</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-semibold">Scrolled most of it</th>
                </tr>
              </thead>
              <tbody>
                {report.pages.map((p) => (
                  <tr key={p.path} className="border-t border-slate-100 tabular-nums">
                    <th scope="row" className="px-5 py-2.5 text-left font-medium text-navy-deep">{pageName(p.path)}</th>
                    <td className="px-3 py-2.5 text-right">{p.views.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right">{p.visits.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right">{duration(p.seconds / p.views)}</td>
                    <td className="px-5 py-2.5 text-right">{pct(p.deep, p.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="What people press" sub="Links and buttons, and where on the site they sit">
          <Ranked rows={report.clicks.slice(0, 12).map((c) => ({ k: clickName(c.target), sub: AREA_NAME[c.area ?? ''], n: c.n }))} />
        </Panel>
        <div className="space-y-6">
          <Panel title="Phone, email and WhatsApp taps" sub="A tap, not proof that a call was made">
            <Donut center="taps" parts={['call', 'email', 'whatsapp'].map((k) => ({ k: CONTACT_NAME[k], n: report.contacts[k] ?? 0 }))} />
          </Panel>
          <Panel title="How far they scroll" sub="Page views that reached each point">
            <Columns head={['Point', 'Page views']} ticks={['Quarter', 'Half', 'Three quarters', 'The end']}
              bars={[['25', 'A quarter down'], ['50', 'Half way'], ['75', 'Three quarters'], ['100', 'The end']].map(([k, label]) => ({ label, n: report.scroll[k] ?? 0 }))} />
          </Panel>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="Forms started" sub="First touch only. What people type is never recorded">
          <Ranked rows={report.forms.map((f) => ({ k: f.area === 'chat' ? 'Assistant message' : f.area === 'footer' ? 'Newsletter sign up' : `Form on ${pageName(f.path)}`, sub: f.area === 'page' ? undefined : `from ${pageName(f.path)}`, n: f.n }))} />
        </Panel>
        <Panel flush title="Links out" sub="Other sites and documents people opened"><Ranked rows={report.left_for} empty="Nobody has followed a link out in this period." /></Panel>
      </div>
      <HowCounted />
    </Frame>
  );
}
