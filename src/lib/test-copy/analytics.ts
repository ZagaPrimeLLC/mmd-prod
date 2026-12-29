import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { Kind, SiteEvent } from '../analytics/events';
import type { Live, Report, Totals } from '../analytics/read';
import { TZ, addDays, todayYmd } from '../analytics/range';
import type { CookieJar } from './store';

/**
 * TEST COPY ONLY. Made up visits, plus the real ones made in this browser, which
 * stay in its own cookies. Works out the same answers as site_report and
 * site_live do in the database.
 */

type Visit = { id: string; at: number; day: string; hour: number; landing: string; source: string | null; medium: string | null; campaign: string | null; device: string; country: string | null; region: string | null; city: string | null };
type Ev = { visit: string; at: number; day: string; kind: Kind; path: string; target: string | null; area: string | null; n: number | null };
type Data = { visits: Visit[]; events: Ev[] };

const dayOf = (at: number) => todayYmd(new Date(at));
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' });

/** The same made up numbers every time, so the charts do not jump between loads. */
function random(seed: number) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function pick<T>(r: () => number, options: [T, number][]): T {
  let x = r() * options.reduce((t, o) => t + o[1], 0);
  for (const [v, w] of options) if ((x -= w) < 0) return v;
  return options[0][0];
}

const SOURCES: [[string | null, string | null, string | null], number][] = [
  [[null, null, null], 32], [['google.com', null, null], 30], [['bing.com', null, null], 5], [['facebook.com', null, null], 9], [['instagram.com', null, null], 5],
  [['indeed.com', null, null], 8], [['careerplug.com', null, null], 6], [['nj.gov', null, null], 3], [['google', 'cpc', 'dsp hiring'], 5], [['newsletter', 'email', 'december update'], 2],
];
const PATHS: [string, number][] = [['/', 30], ['/services', 16], ['/careers', 24], ['/contact', 14], ['/about', 9], ['/mission', 4], ['/contact/testimonials', 3]];
const TOWNS: [string, number][] = [['Edison', 14], ['South Plainfield', 12], ['Newark', 11], ['Paterson', 9], ['Elizabeth', 8], ['Plainfield', 7], ['New Brunswick', 7], ['Woodbridge', 5], ['Trenton', 4], ['Piscataway', 4], ['Milltown', 0.05], ['Allentown', 0.04]];
const HOURS: [number, number][] = Array.from({ length: 24 }, (_, h) => [h, [1, 0.6, 0.4, 0.3, 0.4, 0.8, 2, 4, 6, 8, 9, 9, 10, 9, 8, 8, 7, 6, 6, 7, 8, 7, 4, 2][h]]);
const DAYS = 200;

let made: { today: string; data: Data } | null = null;
function madeUp(today: string): Data {
  if (made?.today === today) return made.data;
  const visits: Visit[] = [];
  const events: Ev[] = [];
  const now = Date.now();
  for (let back = DAYS - 1; back >= 0; back--) {
    const day = addDays(today, -back);
    const seed = Date.parse(day) / 864e5;
    const r = random(seed);
    const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    const count = Math.round((weekend ? 9 : 19) * (1.35 - back / DAYS) * (0.7 + r() * 0.6));
    for (let i = 0; i < count; i++) {
      const hour = pick(r, HOURS);
      const at = Date.parse(`${day}T00:00:00Z`) + 5 * 36e5 + hour * 36e5 + Math.floor(r() * 36e5);
      const [source, medium, campaign] = pick(r, SOURCES);
      const near = r() < 0.86;
      const landing = pick(r, PATHS);
      const id = `m${seed}x${i}`;
      const device = pick(r, [['phone', 63], ['computer', 33], ['tablet', 4]]);
      const pages = pick(r, [[1, 46], [2, 24], [3, 15], [4, 8], [6, 7]]);
      if (at > now - 40 * 6e4) continue;
      visits.push({ id, at, day, hour, landing, source, medium, campaign, device, country: near || r() < 0.8 ? 'US' : 'NG', region: near ? 'NJ' : pick(r, [['NY', 6], ['PA', 5], ['FL', 1]]), city: near ? pick(r, TOWNS) : null });
      let path = landing;
      let t = at;
      const add = (kind: Kind, more: Partial<Ev> = {}) => events.push({ visit: id, at: t, day, kind, path, target: null, area: null, n: null, ...more });
      for (let p = 0; p < pages; p++) {
        add('view');
        const seconds = Math.round(8 + r() * r() * 150);
        for (const mark of [25, 50, 75, 100]) if (r() < 1.02 - mark / 130) add('scroll', { n: mark }); else break;
        if (path === '/contact' && r() < 0.35) add('form_start', { area: 'page' });
        if (path === '/careers' && r() < 0.3) add('form_start', { area: 'page' });
        if (r() < 0.07) add('contact', { target: pick(r, [['call', 7], ['email', 3]]), area: pick(r, [['header', 5], ['page', 3], ['footer', 2]]) });
        if (r() < 0.05) add('click', { target: 'open-chat', area: 'chat' });
        if (r() < 0.02) add('outbound', { target: 'nj.gov', area: 'page' });
        t += seconds * 1000;
        add('time', { n: seconds });
        if (p < pages - 1) {
          const next = pick(r, PATHS.filter(([k]) => k !== path));
          add('click', { target: next, area: pick(r, [['header', 6], ['page', 5], ['footer', 1]]) });
          path = next;
        }
      }
    }
  }
  made = { today, data: { visits, events } };
  return made.data;
}

// ── This browser's own visits
const NAME = 'mmdwa';
const CHUNK = 3200;
const CHUNKS = 3;
type Mine = { v: Record<string, Omit<Visit, 'id' | 'day' | 'hour'>>; e: [string, string, number, Kind, string, string | null, string | null, number | null][] };

function mine(jar: CookieJar): Mine {
  let packed = '';
  for (let i = 0; i < CHUNKS; i++) packed += jar.get(`${NAME}${i}`)?.value ?? '';
  try {
    return packed ? (JSON.parse(inflateRawSync(Buffer.from(packed, 'base64url'), { maxOutputLength: 500_000 }).toString()) as Mine) : { v: {}, e: [] };
  } catch {
    return { v: {}, e: [] };
  }
}

export function keepVisit(jar: CookieJar, events: Pick<SiteEvent, 'id' | 'visit' | 'at' | 'kind' | 'path'>[], visit: Record<string, string | null>) {
  const m = mine(jar);
  const seen = new Set(m.e.map((e) => e[0]));
  for (const raw of events) {
    const e = raw as SiteEvent;
    const id = e.id.split('.').slice(1).join('.');
    if (seen.has(id)) continue;
    const at = Date.parse(e.at) || Date.now();
    const v = e.visit.slice(0, 8);
    m.v[v] ??= { at, landing: e.path, source: visit.source, medium: visit.medium, campaign: visit.campaign, device: visit.device ?? 'computer', country: visit.country, region: visit.region, city: visit.city };
    m.e.push([id, v, at, e.kind, e.path, e.target ?? null, e.area ?? null, e.n ?? null]);
  }
  for (let keep = 250; keep > 0; keep -= 50) {
    m.e = m.e.slice(-keep);
    const packed = deflateRawSync(JSON.stringify(m), { level: 9 }).toString('base64url');
    if (packed.length > CHUNK * CHUNKS) continue;
    for (let i = 0; i < CHUNKS; i++) {
      const part = packed.slice(i * CHUNK, (i + 1) * CHUNK);
      if (part) jar.set(`${NAME}${i}`, part, { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL, path: '/', maxAge: 7 * 86400 });
      else jar.delete(`${NAME}${i}`);
    }
    return;
  }
}

export function forgetVisits(jar: CookieJar) {
  for (let i = 0; i < CHUNKS; i++) jar.delete(`${NAME}${i}`);
}

function all(jar: CookieJar): Data {
  const base = madeUp(todayYmd());
  const m = mine(jar);
  return {
    visits: [...base.visits, ...Object.entries(m.v).map(([id, v]) => ({ ...v, id, day: dayOf(v.at), hour: Number(hourFmt.format(v.at)) }))],
    events: [...base.events, ...m.e.map(([, visit, at, kind, path, target, area, n]) => ({ visit, at, day: dayOf(at), kind, path, target, area, n }))],
  };
}

// ── The same sums as the database
function tally<T>(rows: T[], key: (r: T) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r); if (k !== null) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
const counts = (t: [string, number][], limit = 10) => t.slice(0, limit).map(([k, n]) => ({ k, n }));

function totals({ visits, events }: Data): Totals {
  const of = (kind: Kind) => events.filter((e) => e.kind === kind);
  return {
    visits: visits.length, views: of('view').length, clicks: of('click').length, contacts: of('contact').length,
    seconds: of('time').reduce((t, e) => t + (e.n ?? 0), 0),
    requests: Math.round(visits.length * 0.041), careers: Math.round(visits.length * 0.028),
  };
}

export function siteReport(jar: CookieJar, from: string, to: string): Report {
  const data = all(jar);
  const between = (a: string, b: string): Data => ({ visits: data.visits.filter((v) => v.day >= a && v.day <= b), events: data.events.filter((e) => e.day >= a && e.day <= b) });
  const days = (Date.parse(to) - Date.parse(from)) / 864e5 + 1;
  const cur = between(from, to);
  const of = (kind: Kind) => cur.events.filter((e) => e.kind === kind);
  const visitsBy = new Map(tally(cur.visits, (v) => v.day));
  const viewsBy = new Map(tally(of('view'), (e) => e.day));
  const towns = tally(cur.visits, (v) => (v.country === 'US' && v.city ? `${v.city}${v.region ? `, ${v.region}` : ''}` : null));
  const perVisit = tally(of('view'), (e) => e.visit).map(([, n]) => n);
  const split = (t: [string, number][]) => t.map(([k, n]) => { const [a, b] = k.split('|'); return { a, b: b || null, n }; });

  return {
    now: totals(cur), before: totals(between(addDays(from, -days), addDays(from, -1))),
    since: new Date(Math.min(...data.visits.map((v) => v.at))).toISOString(),
    days: Array.from({ length: days }, (_, i) => { const day = addDays(from, i); return { day, visits: visitsBy.get(day) ?? 0, views: viewsBy.get(day) ?? 0 }; }),
    hours: Object.fromEntries(tally(cur.visits, (v) => String(v.hour))),
    sources: split(tally(cur.visits, (v) => `${v.source ?? ''}|${v.medium ?? ''}`)).map((s) => ({ source: s.a || null, medium: s.b, n: s.n })),
    campaigns: counts(tally(cur.visits, (v) => v.campaign)),
    devices: Object.fromEntries(tally(cur.visits, (v) => v.device)),
    countries: counts(tally(cur.visits, (v) => v.country), 8),
    states: counts(tally(cur.visits, (v) => (v.country === 'US' ? v.region : null)), 8),
    towns: counts(towns.filter(([, n]) => n >= 3)),
    small_towns: towns.filter(([, n]) => n < 3).reduce((t, [, n]) => t + n, 0),
    landings: counts(tally(cur.visits, (v) => v.landing)),
    depth: { 1: perVisit.filter((n) => n === 1).length, 2: perVisit.filter((n) => n === 2).length, 3: perVisit.filter((n) => n === 3 || n === 4).length, 5: perVisit.filter((n) => n >= 5).length },
    pages: tally(of('view'), (e) => e.path).map(([path, views]) => {
      const here = cur.events.filter((e) => e.path === path);
      return {
        path, views, visits: new Set(here.filter((e) => e.kind === 'view').map((e) => e.visit)).size,
        seconds: here.reduce((t, e) => t + (e.kind === 'time' ? e.n ?? 0 : 0), 0), deep: here.filter((e) => e.kind === 'scroll' && e.n === 75).length,
      };
    }),
    clicks: split(tally(of('click'), (e) => `${e.target}|${e.area ?? ''}`)).slice(0, 25).map((c) => ({ target: c.a, area: c.b, n: c.n })),
    contacts: Object.fromEntries(tally(of('contact'), (e) => e.target)),
    forms: split(tally(of('form_start'), (e) => `${e.path}|${e.area ?? ''}`)).map((f) => ({ path: f.a, area: f.b, n: f.n })),
    scroll: Object.fromEntries(tally(of('scroll'), (e) => String(e.n))),
    left_for: counts(tally(cur.events.filter((e) => e.kind === 'outbound' || e.kind === 'download'), (e) => e.target)),
  };
}

export function liveReport(jar: CookieJar): Live {
  const now = Date.now();
  const events = all(jar).events.filter((e) => e.at >= now - 30 * 6e4);
  const views = events.filter((e) => e.kind === 'view');
  const pages = tally([...new Set(views.map((e) => `${e.path}|${e.visit}`))], (k) => k.split('|')[0]);
  return {
    at: new Date(now).toISOString(),
    visits: new Set(events.map((e) => e.visit)).size, views: views.length,
    minutes: tally(views, (e) => String(Math.floor(e.at / 6e4) * 6e4)).map(([m, n]) => ({ m: new Date(Number(m)).toISOString(), n })),
    pages: counts(pages, 8),
    latest: events.filter((e) => e.kind !== 'time' && e.kind !== 'scroll').sort((a, b) => b.at - a.at).slice(0, 20)
      .map((e) => ({ at: new Date(e.at).toISOString(), kind: e.kind, path: e.path, target: e.target })),
  };
}
