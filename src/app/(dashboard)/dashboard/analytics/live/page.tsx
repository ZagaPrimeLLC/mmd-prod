import { Frame, Figure, NoAccess, NotLoaded, Panel, Ranked } from '@/components/crm/analytics/parts';
import { Columns } from '@/components/crm/analytics/charts';
import AutoRefresh from '@/components/crm/analytics/AutoRefresh';
import { getSession } from '@/lib/crm/session';
import { canSeeAnalytics, getLive } from '@/lib/analytics/read';
import { TZ } from '@/lib/analytics/range';
import { CONTACT_NAME, clickName, pageName } from '@/lib/analytics/labels';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Live now' };

const clock = (t: string | number) => new Date(t).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });

function did(e: { kind: string; path: string; target: string | null }): string {
  if (e.kind === 'view') return `Opened ${pageName(e.path)}`;
  if (e.kind === 'contact') return `Tapped the ${(CONTACT_NAME[e.target ?? ''] ?? 'contact link').replace(/^[PE]/, (c) => c.toLowerCase())} on ${pageName(e.path)}`;
  if (e.kind === 'form_start') return `Started a form on ${pageName(e.path)}`;
  if (e.kind === 'click') return `${e.target?.startsWith('/') ? 'Pressed a link' : ''} ${clickName(e.target ?? '').replace(/^To /, 'to ')} from ${pageName(e.path)}`.trim();
  return `Left for ${e.target} from ${pageName(e.path)}`;
}

export default async function LivePage() {
  const { supabase, role } = await getSession();
  const live = canSeeAnalytics(role) ? await getLive(supabase) : null;
  const lead = 'The last 30 minutes on the website. Updates by itself.';
  if (!live) return <Frame tab="Live now" lead={lead}>{canSeeAnalytics(role) ? <NotLoaded /> : <NoAccess />}</Frame>;

  const by = new Map(live.minutes.map((x) => [new Date(x.m).getTime(), x.n]));
  const end = Math.floor(new Date(live.at).getTime() / 60_000) * 60_000;
  const minutes = Array.from({ length: 30 }, (_, i) => end - (29 - i) * 60_000);

  return (
    <Frame tab="Live now" lead={lead}>
      <AutoRefresh seconds={15} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Figure label="Visits with activity" value={live.visits.toLocaleString()} />
        <Figure label="Pages viewed" value={live.views.toLocaleString()} />
        <Figure label="Last checked" value={clock(live.at)} note="Every 15 seconds while this tab is open" />
      </div>
      <Panel title="Pages viewed, minute by minute">
        <Columns head={['Minute', 'Pages viewed']} ticks={[clock(minutes[0]), clock(minutes[15]), 'Now']} bars={minutes.map((m) => ({ label: clock(m), n: by.get(m) ?? 0 }))} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel flush title="Pages in use" sub="Visits"><Ranked rows={live.pages.map((p) => ({ k: pageName(p.k), n: p.n }))} empty="Quiet right now." /></Panel>
        <Panel flush title="Latest activity" sub="What was done, never by whom">
          {live.latest.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">Quiet right now.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {live.latest.map((e, i) => (
                <li key={i} className="flex gap-4 px-5 py-2.5"><span className="w-16 shrink-0 tabular-nums text-slate-500">{clock(e.at)}</span><span className="text-slate-800">{did(e)}</span></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </Frame>
  );
}
