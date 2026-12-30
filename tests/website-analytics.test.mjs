import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** What the visit counter keeps, what it refuses, and how the reports name things. */

function route({ env = {}, fail = false } = {}) {
  const calls = [];
  class NextResponse { constructor(body, init = {}) { this.status = init.status ?? 200; this.headers = new Headers(init.headers); } }
  const createClient = () => ({ rpc: async (name, args) => { calls.push({ name, ...args }); return { error: fail ? { message: 'down' } : null }; } });
  const { POST } = loadTs('app/api/t/route.ts', { 'next/server': { NextResponse }, '@supabase/supabase-js': { createClient } });
  const post = async (body, { headers = {}, cookies = {} } = {}) => {
    const before = { ...process.env };
    Object.assign(process.env, env);
    try {
      return await POST({
        text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
        headers: new Headers({ 'user-agent': 'Mozilla/5.0 (iPhone) Mobile Safari', ...headers }),
        cookies: { get: (k) => (cookies[k] ? { value: cookies[k] } : undefined) },
      });
    } finally {
      for (const k of Object.keys(env)) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k];
    }
  };
  return { post, calls };
}
let n = 0;
const ev = (kind, more = {}) => ({ id: `abcdefgh.${n++}`, visit: 'abcdefgh12345678', at: new Date().toISOString(), kind, path: '/contact', ...more });

test('a normal batch is passed on with an estimated place and no address', async () => {
  const { post, calls } = route();
  const res = await post({ source: { host: 'www.google.com' }, events: [ev('view'), ev('click', { target: '/careers', area: 'header' })] },
    { headers: { 'x-forwarded-for': '203.0.113.9', 'x-vercel-ip-country': 'US', 'x-vercel-ip-country-region': 'NJ', 'x-vercel-ip-city': 'South%20Plainfield' } });
  assert.equal(res.status, 204);
  assert.deepEqual(calls[0].p_visit, { source: 'google.com', medium: null, campaign: null, device: 'phone', country: 'US', region: 'NJ', city: 'South Plainfield' });
  assert.equal(calls[0].p_events.length, 2);
  assert.ok(!JSON.stringify(calls).includes('203.0.113.9'));
});

test('robots, the MMD team and previews are not counted', async () => {
  const { post, calls } = route();
  await post({ events: [ev('view')] }, { headers: { 'user-agent': 'Googlebot/2.1' } });
  await post({ events: [ev('view')], source: { automated: true } });
  await post({ events: [ev('view')] }, { cookies: { mmd_staff: '1' } });
  await route({ env: { VERCEL_ENV: 'preview' } }).post({ events: [ev('view')] });
  assert.equal(calls.length, 0);
});

test('private links and anything personal never reach the database', async () => {
  const { post, calls } = route();
  await post({
    source: { source: 'jane@example.com', campaign: 'call 7325550100', medium: 'email' },
    events: [
      ev('view', { path: '/welcome/abc123' }), ev('view', { path: '/dashboard' }), ev('view', { path: '/contact?name=Jane' }),
      ev('click', { target: 'mailto:jane@example.com' }), ev('contact', { target: '+17325550100' }), ev('typed', { target: 'x' }),
      ev('form_start', { target: 'Jane Doe', note: 'seizures' }), ev('download', { target: '../../etc/passwd' }),
    ],
  });
  const kept = JSON.stringify(calls);
  assert.equal(calls[0].p_events.length, 1);
  assert.equal(calls[0].p_visit.source, null);
  assert.equal(calls[0].p_visit.campaign, null);
  for (const word of ['Jane', 'jane', 'seizures', '7325550100', 'welcome', 'passwd']) assert.ok(!kept.includes(word), word);
});

test('a broken batch, an outage and a flood each get the right answer', async () => {
  assert.equal((await route().post('not json')).status, 400);
  assert.equal((await route().post('x'.repeat(40_000))).status, 413);
  assert.equal((await route({ fail: true }).post({ events: [ev('view')] })).status, 503);
  const { post } = route();
  let last;
  for (let i = 0; i < 61; i++) last = await post({ events: [ev('view')] });
  assert.equal(last.status, 429);
});

test('a failed batch is tried once more, and only when that could help', () => {
  const { analyticsRetryDelay } = loadTs('lib/analytics/retry.ts');
  assert.equal(analyticsRetryDelay(400, null), null);
  assert.equal(analyticsRetryDelay(503, null), 5000);
  assert.equal(analyticsRetryDelay(429, '60'), 60_000);
  assert.equal(analyticsRetryDelay(503, '99999'), 300_000);
});

test('periods are whole New Jersey days, and a year is shown by week', () => {
  const { parseRange, series, delta, duration } = loadTs('lib/analytics/range.ts');
  const late = new Date('2027-01-01T03:30:00Z'); // still December 31 in New Jersey
  assert.deepEqual(parseRange('7d', late), { key: '7d', days: 7, from: '2026-12-25', to: '2026-12-31' });
  assert.equal(parseRange('nonsense', late).key, '28d');
  const week = parseRange('7d', late);
  const points = series(week, [{ day: '2026-12-31', visits: 3, views: 9 }]);
  assert.equal(points.length, 7);
  assert.deepEqual(points.at(-1), { label: 'Dec 31', visits: 3, views: 9 });
  const year = series(parseRange('365d', late), [{ day: '2026-12-31', visits: 3, views: 9 }, { day: '2026-12-25', visits: 2, views: 2 }]);
  assert.equal(year.length, 52);
  assert.equal(year.at(-1).visits, 5);
  assert.equal(delta(12, 10).text, '20% up');
  assert.equal(delta(5, 0).dir, 'flat');
  assert.equal(duration(125), '2m 5s');
});

test('sources and pages read in plain words', () => {
  const { channel, sourceName, pageName, clickName } = loadTs('lib/analytics/labels.ts');
  assert.equal(channel(null, null), 'Typed or saved');
  assert.equal(channel('google.com', null), 'Search');
  assert.equal(channel('mail.google.com', null), 'Other sites');
  assert.equal(channel('google', 'cpc'), 'Ads and campaigns');
  assert.equal(channel('l.facebook.com', null), 'Social');
  assert.equal(channel('app.careerplug.com', null), 'Other sites');
  assert.equal(channel('reddit-like.example.org', null), 'Other sites');
  assert.equal(sourceName('l.facebook.com'), 'Facebook');
  assert.equal(sourceName('t.co'), 'X');
  assert.equal(pageName('/careers/dsp-paterson'), 'Job: DSP paterson');
  assert.equal(clickName('/contact'), 'To Contact');
});

test('chart scales are round and never cut the tallest point', () => {
  const { niceTop } = loadTs('components/crm/analytics/charts.tsx', { react: { useState: () => [] }, 'react/jsx-runtime': {} });
  for (let v = 0; v < 5000; v += 7) {
    const top = niceTop(v);
    assert.ok(top >= v && top % 4 === 0, `${v} gave ${top}`);
  }
});

test('signing in on the CRM address also marks the website, and only on the real domain', () => {
  const { teamCookieDomain } = loadTs('lib/analytics/team.ts');
  for (const h of ['crm.mmdcommunitycare.com', 'www.mmdcommunitycare.com:443', 'mmdcommunitycare.com']) assert.equal(teamCookieDomain(h), 'mmdcommunitycare.com', h);
  for (const h of ['mmd-prod.vercel.app', 'notmmdcommunitycare.com', 'localhost:3000', '', null]) assert.equal(teamCookieDomain(h), undefined, String(h));
});
