import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { AREAS, KINDS, cleanFile, cleanHost, cleanTag, type Area, type Kind } from '@/lib/analytics/events';
import { isPublicPath } from '@/lib/analytics/paths';
import { TEAM_COOKIE } from '@/lib/analytics/team';

/**
 * Where the public site's visit counts arrive. Each batch is checked, cut down
 * to the list in lib/analytics/events.ts and passed to
 * proj_mmd.record_site_events. The visitor's internet address is used for a
 * moment, to stop a runaway browser, and is never saved. Town and state come
 * from the hosting provider and are approximate.
 */

const MAX_BYTES = 32 * 1024;
const MAX_EVENTS = 50;
const PER_MINUTE = 60;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|lighthouse|pingdom|uptime|monitor|curl\/|wget\/|python|axios\/|node-fetch|go-http-client|prerender|phantom/i;

// Kept in memory by each server, so it blunts a flood rather than stopping one.
// The database has its own limits.
const recent = new Map<string, { n: number; until: number }>();
function tooMany(address: string): boolean {
  const now = Date.now();
  const seen = recent.get(address);
  if (!seen || seen.until < now) {
    if (recent.size > 5000) recent.clear();
    recent.set(address, { n: 1, until: now + 60_000 });
    return false;
  }
  return ++seen.n > PER_MINUTE;
}

function device(agent: string): string {
  if (/iPad|Tablet|PlayBook|Silk/i.test(agent) || (/Android/i.test(agent) && !/Mobile/i.test(agent))) return 'tablet';
  return /Mobi|iPhone|Android/i.test(agent) ? 'phone' : 'computer';
}

/** What a target may be for each kind of event. Anything else is dropped. */
function cleanTarget(kind: Kind, v: unknown): string | null {
  if (kind === 'click') return isPublicPath(v) || (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v)) ? v : null;
  if (kind === 'contact') return v === 'call' || v === 'email' || v === 'whatsapp' ? v : null;
  if (kind === 'outbound') return cleanHost(v);
  if (kind === 'download') return cleanFile(v);
  return null;
}

function cleanEvent(raw: unknown) {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kind = e.kind as Kind;
  if (!KINDS.includes(kind) || !isPublicPath(e.path)) return null;
  if (typeof e.id !== 'string' || !/^[A-Za-z0-9._-]{8,96}$/.test(e.id)) return null;
  if (typeof e.visit !== 'string' || !/^[A-Za-z0-9]{8,64}$/.test(e.visit)) return null;
  const target = cleanTarget(kind, e.target);
  if (!target && ['click', 'contact', 'outbound', 'download'].includes(kind)) return null;
  const n = kind === 'time' || kind === 'scroll' ? Math.floor(Number(e.n)) : null;
  if (n !== null && !(n >= 1 && n <= 1800)) return null;
  const path = e.path.length > 1 ? e.path.replace(/\/$/, '') : e.path;
  return {
    id: e.id, visit: e.visit, at: typeof e.at === 'string' ? e.at.slice(0, 30) : null, kind, path, target,
    area: AREAS.includes(e.area as Area) ? e.area : null, n,
  };
}

const header = (request: NextRequest, name: string, ok: RegExp): string | null => {
  try {
    const v = decodeURIComponent(request.headers.get(name) ?? '');
    return ok.test(v) ? v : null;
  } catch {
    return null;
  }
};

const done = (status = 204, headers?: HeadersInit) => new NextResponse(null, { status, headers });

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return done(413);
  let body: { source?: Record<string, unknown>; events?: unknown[] };
  try { body = JSON.parse(raw); } catch { return done(400); }

  const events = (Array.isArray(body?.events) ? body.events : []).slice(0, MAX_EVENTS).map(cleanEvent).filter((e) => e !== null);
  if (!events.length) return done();
  if (tooMany(request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown')) return done(429, { 'Retry-After': '60' });

  // Robots and the MMD team are not visitors, and a preview is not the site.
  const agent = request.headers.get('user-agent') ?? '';
  const source = body.source && typeof body.source === 'object' ? body.source : {};
  if (!agent || BOT.test(agent) || source.automated === true) return done();
  if (request.cookies.get(TEAM_COOKIE)?.value === '1') return done();
  const visit = {
    source: cleanTag(source.source) ?? cleanHost(source.host),
    medium: cleanTag(source.medium),
    campaign: cleanTag(source.campaign),
    device: device(agent),
    country: header(request, 'x-vercel-ip-country', /^[A-Z]{2}$/),
    region: header(request, 'x-vercel-ip-country-region', /^[A-Z0-9]{1,3}$/),
    city: header(request, 'x-vercel-ip-city', /^[\p{L} .'-]{1,60}$/u),
  };
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1') {
    const [{ cookies }, { keepVisit }] = await Promise.all([import('next/headers'), import('@/lib/test-copy/analytics')]);
    keepVisit(await cookies(), events as never, visit);
    return done();
  }
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return done();

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: process.env.NEXT_PUBLIC_SUPABASE_SCHEMA ?? 'proj_mmd' },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc('record_site_events', {
    p_events: events,
    p_visit: visit,
  });
  if (error) {
    console.error('visit counts were not saved:', error.message);
    return done(503, { 'Retry-After': '30' });
  }
  return done();
}
