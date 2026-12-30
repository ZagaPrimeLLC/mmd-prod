import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the website_analytics migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-visits-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind) => readFileSync(new URL(`../supabase/${kind}/20261229190000_website_analytics.sql`, import.meta.url), 'utf8');
const quote = (v) => `$j$${JSON.stringify(v)}$j$::jsonb`;

const as = (dbRole, teamRole, query) => sql(`begin; set local role ${dbRole}; set local test.team_role = '${teamRole}'; ${query}; commit;`);
const record = (events, visit = {}) => Number(as('anon', '', `select proj_mmd.record_site_events(${quote(events)}, ${quote(visit)})`));
const today = () => sql(`select (now() at time zone 'America/New_York')::date`);
const report = (role = 'leadership', from = 6) => JSON.parse(as('authenticated', role, `select proj_mmd.site_report('${today()}'::date - ${from}, '${today()}')`));

let n = 0;
const visitId = (name) => `visit${name}`.padEnd(12, '0');
const ev = (visit, kind, path = '/', more = {}) => ({ id: `${visitId(visit)}.${n++}`, visit: visitId(visit), at: new Date().toISOString(), kind, path, ...more });

before(async () => {
  if (!url) {
    run('docker', ['run', '--detach', '--rm', '--pull=never', '--name', container, '--tmpfs', '/var/lib/postgresql/data', '--env', 'POSTGRES_PASSWORD=local-test-only', 'postgres:17-alpine']);
    started = true;
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      try { run('docker', ['exec', container, 'pg_isready', '-U', 'postgres']); ready = true; } catch { await delay(250); }
    }
    assert.ok(ready);
  }
  sql(`
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    create schema proj_mmd;
    grant usage on schema proj_mmd to anon, authenticated;
    alter default privileges in schema proj_mmd grant all on tables to anon, authenticated; -- as Supabase does
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$
      select coalesce(current_setting('test.team_role', true) = any(roles), false) $$;
    create table proj_mmd.inquiries (id uuid primary key default gen_random_uuid(), name text, service_interested text, created_at timestamptz not null default now());
    create table proj_mmd.bookings (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());
    create table proj_mmd.applicants (id uuid primary key default gen_random_uuid(), source text, created_at timestamptz not null default now());
    insert into proj_mmd.inquiries (name, service_interested) values ('A', null), ('B', 'chat-assistant'), ('C', 'dsp-application');
    insert into proj_mmd.bookings default values;
    insert into proj_mmd.applicants (source) values ('Website'), ('CareerPlug');
  `);
  sql(file('migrations'));
  sql(file('migrations')); // running it twice changes nothing
}, { timeout: 60000 });
after(() => { if (started) run('docker', ['rm', '-f', container]); });

test('counts a visit once, however many times a batch arrives', () => {
  const batch = [ev('one', 'view'), ev('one', 'click', '/', { target: '/contact', area: 'header' }), ev('one', 'view', '/contact'), ev('one', 'time', '/contact', { n: 40 })];
  const from = { source: 'google.com', device: 'phone', country: 'US', region: 'NJ', city: 'Edison' };
  assert.equal(record(batch, from), 4);
  assert.equal(record(batch, from), 0);
  const r = report();
  assert.equal(r.now.visits, 1);
  assert.equal(r.now.views, 2);
  assert.equal(r.now.seconds, 40);
  assert.deepEqual(r.clicks, [{ n: 1, area: 'header', target: '/contact' }]);
  assert.deepEqual(r.landings, [{ k: '/', n: 1 }]);
  assert.equal(r.days.length, 7);
  assert.equal(r.days.at(-1).visits, 1);
  assert.equal(r.days.at(-1).views, 2);
});

test('refuses private links, personal details and anything not on the list', () => {
  const bad = [
    ev('two', 'view', '/welcome/secret-token'), ev('two', 'view', '/dashboard/people'), ev('two', 'view', '/contact?email=a@b.co'),
    ev('two', 'typed', '/contact', { target: 'hello' }), ev('two', 'outbound', '/', { target: 'person@example.com' }),
    ev('two', 'time', '/', { n: -5 }), { ...ev('two', 'view'), visit: "x'; drop table" }, 'nonsense', null,
  ];
  assert.equal(record(bad), 0);
  assert.equal(record([ev('two', 'form_start', '/contact', { target: 'my name is' })]), 1);
  assert.equal(sql(`select count(*) from proj_mmd.site_events where kind = 'form_start' and target is not null`), '0');
});

test('small towns are grouped and never named', () => {
  for (const v of ['townA', 'townB', 'townC']) record([ev(v, 'view')], { country: 'US', region: 'NJ', city: 'Newark' });
  record([ev('townD', 'view')], { country: 'US', region: 'NJ', city: 'Tavistock' });
  const r = report();
  assert.deepEqual(r.towns, [{ k: 'Newark, NJ', n: 3 }]);
  assert.equal(r.small_towns, 2);
  assert.ok(!JSON.stringify(r).includes('Tavistock'));
});

test('requests and job applications come from the CRM and are kept apart', () => {
  const r = report();
  assert.equal(r.now.requests, 3);
  assert.equal(r.now.careers, 2);
  assert.equal(r.before.requests, 0);
});

test('only admin, ops and leadership can read, and only as totals', () => {
  for (const role of ['admin', 'ops', 'leadership']) assert.ok(report(role).now.visits > 0);
  assert.throws(() => report('viewer'), /leadership/);
  assert.throws(() => as('anon', 'admin', `select proj_mmd.site_report(current_date, current_date)`), /permission denied/);
  assert.throws(() => as('authenticated', 'viewer', 'select proj_mmd.site_live()'), /leadership/);
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['site_visits', 'site_events']) assert.throws(() => as(role, 'admin', `select * from proj_mmd.${table}`), /permission denied/);
    assert.throws(() => as(role, 'admin', `insert into proj_mmd.site_visits (id, started_at, landing) values ('x', now(), '/')`), /permission denied/);
    assert.throws(() => as(role, 'admin', 'select proj_mmd.purge_site_visits()'), /permission denied/);
  }
});

test('the live page covers the last half hour', () => {
  const live = JSON.parse(as('authenticated', 'ops', 'select proj_mmd.site_live()'));
  assert.ok(live.visits >= 5);
  assert.ok(live.latest.some((e) => e.kind === 'click' && e.target === '/contact'));
  assert.ok(!JSON.stringify(live).includes('visit'.padEnd(5) + 'one'));
});

test('one visit and one hour each have a limit', () => {
  sql(`insert into proj_mmd.site_events (id, visit_id, at, kind, path) select 'fill' || i, '${visitId('one')}', now() - interval '2 hours', 'view', '/' from generate_series(1, 1000) i`);
  assert.equal(record([ev('one', 'view')]), 0);
  sql(`insert into proj_mmd.site_events (id, visit_id, at, kind, path) select 'more' || i, '${visitId('townA')}', now(), 'view', '/' from generate_series(1, 5001) i`);
  assert.equal(record([ev('late', 'view')]), 0);
  sql(`delete from proj_mmd.site_events where id like 'fill%' or id like 'more%'`);
});

test('thirteen months are kept', () => {
  sql(`insert into proj_mmd.site_visits (id, started_at, landing) values ('oldvisit1', now() - interval '14 months', '/'), ('oldvisit2', now() - interval '12 months', '/');
    insert into proj_mmd.site_events (id, visit_id, at, kind, path) values ('oldevent1', 'oldvisit1', now() - interval '14 months', 'view', '/')`);
  assert.equal(sql('select proj_mmd.purge_site_visits()'), '1');
  assert.equal(sql(`select count(*) from proj_mmd.site_events where id = 'oldevent1'`), '0');
  assert.equal(sql(`select count(*) from proj_mmd.site_visits where id = 'oldvisit2'`), '1');
});

test('a year of busy traffic still reads quickly', () => {
  sql(`insert into proj_mmd.site_visits (id, started_at, landing, device) select 'busy' || lpad(i::text, 8, '0'), now() - (i % 360) * interval '1 day', '/', 'phone' from generate_series(1, 20000) i;
    insert into proj_mmd.site_events (id, visit_id, at, kind, path) select 'busy' || i, 'busy' || lpad((1 + i % 20000)::text, 8, '0'), now() - ((1 + i % 20000) % 360) * interval '1 day', 'view', '/about' from generate_series(1, 120000) i; analyze`);
  const start = Date.now();
  assert.ok(report('admin', 364).now.visits > 19000);
  assert.ok(Date.now() - start < 4000, `took ${Date.now() - start} ms`);
});

test('the rollback closes the reports and keeps the counts', () => {
  sql(file('rollback'));
  assert.throws(() => report('admin'), /does not exist/);
  assert.ok(Number(sql('select count(*) from proj_mmd.site_visits')) > 0);
  sql(file('migrations'));
  assert.ok(report('admin').now.visits > 0);
});
