import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the alert_emails migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-alert-emails-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const visitor = (query) => sql(`begin; set local role anon; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
const APP = '00000000-0000-4000-8000-0000000000c1';
const ASK = '00000000-0000-4000-8000-0000000000c2';
const OLD = '00000000-0000-4000-8000-0000000000c3';
const P = '00000000-0000-4000-8000-0000000000c4';
const BASE = `
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    create schema auth; create schema proj_mmd;
    grant usage on schema auth, proj_mmd to authenticated, anon;
    alter default privileges in schema proj_mmd grant all on tables to anon, authenticated; -- as Supabase does
    create table auth.users (id uuid primary key);
    insert into auth.users values ${Object.values(U).map((u) => `('${u}')`).join(',')};
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$
      select coalesce(current_setting('test.team_role', true) = any(roles), false) $$;
    create table proj_mmd.team_roles (user_id uuid primary key, role text not null, updated_at timestamptz);
    insert into proj_mmd.team_roles values ${Object.entries(U).map(([r, u]) => `('${u}', '${r}')`).join(',')};
    create table proj_mmd.inquiries (id uuid primary key default gen_random_uuid(), name text, message text, status text not null default 'new', created_at timestamptz not null default now());
    create table proj_mmd.bookings (id uuid primary key default gen_random_uuid(), name text, status text not null default 'requested', created_at timestamptz not null default now());
    create table proj_mmd.applicants (id uuid primary key default gen_random_uuid(), name text, email text);
    create table proj_mmd.applications (applicant_id uuid references proj_mmd.applicants(id), id uuid primary key default gen_random_uuid(), stage text not null default 'new', created_at timestamptz not null default now());
    alter table proj_mmd.applications enable row level security;
    create policy app_read on proj_mmd.applications for select to authenticated using (true);
    create table proj_mmd.employees (id uuid primary key default gen_random_uuid(), full_name text not null, email text, job_title text, employment text not null default 'active', start_date date, ended_on date);
    create table proj_mmd.trainings (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, name text, status text not null default 'assigned', completed_on date, expires_on date);
    create table proj_mmd.assignments (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, status text not null default 'draft', due_on date);
    create table proj_mmd.cds_access (employee_id uuid primary key references proj_mmd.employees(id) on delete cascade, prior_login text);
    create table proj_mmd.contacts (id uuid primary key default gen_random_uuid(), full_name text);
    create table proj_mmd.activity_log (id uuid primary key default gen_random_uuid(), actor_id uuid, verb text not null, entity_type text, entity_id uuid, meta jsonb not null default '{}', created_at timestamptz not null default now());
    do $$ declare t text; begin
      foreach t in array array['inquiries', 'bookings', 'contacts', 'applicants', 'employees', 'cds_access', 'trainings', 'assignments', 'activity_log'] loop
        execute format('alter table proj_mmd.%I enable row level security', t);
        execute format('create policy team on proj_mmd.%I to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'', ''leadership''])) with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
      end loop; end $$;
    create function proj_mmd.add_business_days(p_from date, p_days integer) returns date language sql immutable set search_path = '' as $$
      select d::date from generate_series(p_from + 1, p_from + p_days * 2 + 7, interval '1 day') d
      where extract(isodow from d) < 6 order by d offset p_days - 1 limit 1 $$;
`;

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
  sql(BASE);
  sql(`alter table auth.users add column email text;
       update auth.users u set email = tr.role || '@mmd.example' from proj_mmd.team_roles tr where tr.user_id = u.id;
       create table public.calls (url text, body jsonb);
       create schema net; create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000)
         returns bigint language sql as $$ insert into public.calls values (url, body); select 1::bigint $$;`);
  for (const f of ['20261229210000_request_alerts', '20261229220000_staff_licenses', '20261229230000_state_courses', '20261230000000_follow_ups', '20261230010000_sources_and_hires',
    '20261230020000_access_and_log', '20261230030000_exclusion_checks', '20261230050000_alert_emails', '20261230050000_alert_emails']) sql(file('migrations', f));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const { emailGroup } = loadTs('lib/crm/alert-mail.ts');
const calls = () => Number(sql('select count(*) from public.calls'));
const take = (key) => { const out = visitor(`select coalesce(jsonb_agg(t order by t.email), '[]') from proj_mmd.take_alert_emails('${key}') t`); return JSON.parse(out); };
const noted = (key, ids, error, back = false) => visitor(`select proj_mmd.note_alert_emails('${key}', '{${ids}}', ${error ? `'${error}'` : 'null'}, ${back})`);
const tick = (role, groups) => as('admin', `update proj_mmd.team_roles set email_alerts = '{${groups}}' where user_id = '${U[role]}'`);
let key;

test('nothing is emailed until somebody is ticked and a key is made', () => {
  tick('ops', 'new');
  sql("insert into proj_mmd.inquiries (name, message) values ('Private Name', 'private words')");
  assert.equal(sql('select count(*) from proj_mmd.alert_emails'), '0');
  assert.equal(calls(), 0);
  assert.throws(() => as('ops', 'select proj_mmd.make_alert_email_key()'), /Only an administrator/);
  key = as('admin', 'select proj_mmd.make_alert_email_key()');
  assert.match(key, /^mmd_mail_[0-9a-f]{64}$/);
  assert.equal(sql(`select count(*) from proj_mmd.alert_email_setup where key_hash like '%${key.slice(9, 30)}%'`), '0');
});

test('a request wakes the website once, and only the ticked person is emailed', () => {
  tick('leadership', 'new,morning');
  sql("begin; insert into proj_mmd.inquiries (name, message) values ('Private Name', 'private words'), ('Other Name', 'more'); insert into proj_mmd.bookings (name) values ('Third Name'); commit;");
  assert.equal(calls(), 1);
  assert.equal(sql('select body::text from public.calls'), '{}');
  const list = take(key);
  assert.deepEqual(list.map((w) => [w.email, w.items]), [
    ['leadership@mmd.example', [{ kind: 'booking', n: 1 }, { kind: 'request', n: 2 }]],
    ['ops@mmd.example', [{ kind: 'booking', n: 1 }, { kind: 'request', n: 2 }]],
  ]);
  assert.doesNotMatch(JSON.stringify(list), /Private|private|Name/);
  assert.deepEqual(take(key), [], 'nobody gets the same one twice');
  for (const w of list) noted(key, w.ids);
  assert.equal(sql('select count(*) from proj_mmd.alert_emails where sent_at is null'), '0');
  assert.notEqual(as('admin', 'select last_sent_at from proj_mmd.alert_email_setup'), '');
});

test('only the key opens the list', () => {
  refused(() => visitor('select * from proj_mmd.alert_emails'));
  refused(() => as('admin', 'select * from proj_mmd.alert_emails'));
  refused(() => as('admin', 'select key_hash from proj_mmd.alert_email_setup'));
  refused(() => as('admin', `select * from proj_mmd.take_alert_emails('${key}')`));
  refused(() => visitor('select proj_mmd.make_alert_email_key()'));
  refused(() => visitor('select proj_mmd.wake_alert_emails()'));
  assert.throws(() => take('mmd_mail_wrong'), /invalid key/);
  assert.throws(() => noted('nope', ''), /invalid key/);
  assert.equal(as('ops', 'select count(*) from proj_mmd.alert_email_setup'), '0');
});

test('a counted alert is replaced, one read in the CRM is dropped, and a lost tick or area stops it', () => {
  sql('delete from proj_mmd.alert_emails');
  sql("select proj_mmd.raise_alert('unanswered', null, 2)");
  sql("select proj_mmd.raise_alert('unanswered', null, 5)");
  assert.equal(sql("select string_agg(n::text, ',') from proj_mmd.alert_emails where kind = 'unanswered'"), '5');
  as('leadership', `update proj_mmd.team_alerts set read_at = now() where user_id = '${U.leadership}'`);
  assert.deepEqual(take(key), []);
  tick('ops', 'new,morning');
  sql("select proj_mmd.raise_alert('license', null, 3)");
  tick('ops', 'new');
  assert.deepEqual(take(key), [], 'the tick was taken away before it went');
  as('admin', `update proj_mmd.team_roles set areas_off = '{applicants}' where user_id = '${U.ops}'`);
  sql(`insert into proj_mmd.applications (applicant_id) values (null)`);
  assert.equal(sql(`select count(*) from proj_mmd.alert_emails where kind = 'application'`), '0');
  as('admin', `update proj_mmd.team_roles set areas_off = '{}' where user_id = '${U.ops}'`);
  tick('viewer', 'new,morning');
  sql(`insert into proj_mmd.team_alerts (user_id, kind) values ('${U.viewer}', 'request')`);
  assert.equal(sql(`select count(*) from proj_mmd.alert_emails where user_id = '${U.viewer}'`), '0');
});

test('one that fails is tried again up to six times, and a refusal from Microsoft uses up none', () => {
  tick('leadership', '');
  sql('delete from proj_mmd.alert_emails');
  sql('insert into proj_mmd.inquiries (name) values (null)');
  const again = () => sql("update proj_mmd.alert_emails set taken_at = now() - interval '5 minutes' where taken_at is not null");
  let [w] = take(key);
  noted(key, w.ids, 'Microsoft did not accept the website (400)', true);
  assert.equal(sql("select tries || '|' || (taken_at is null) from proj_mmd.alert_emails"), '0|true');
  for (let i = 0; i < 6; i++) { [w] = take(key); assert.ok(w); noted(key, w.ids, 'Microsoft did not send the email (403)'); again(); }
  assert.deepEqual(take(key), []);
  assert.match(as('admin', 'select last_error from proj_mmd.alert_email_setup'), /403/);
  const before = calls();
  assert.equal(sql('select proj_mmd.run_alert_emails()'), 'f');
  assert.equal(calls(), before, 'nothing left to try, so the website is left alone');
});

test('a flood waits after ten in an hour and then goes as one', () => {
  sql('delete from proj_mmd.alert_emails');
  for (let i = 0; i < 10; i++) { sql('insert into proj_mmd.inquiries (name) values (null)'); const [w] = take(key); noted(key, w.ids); }
  sql('insert into proj_mmd.inquiries (name) select null from generate_series(1, 40)');
  assert.deepEqual(take(key), []);
  sql("update proj_mmd.alert_emails set sent_at = sent_at - interval '2 hours' where sent_at is not null");
  assert.deepEqual(take(key).map((w) => w.items), [[{ kind: 'request', n: 40 }]]);
});

test('a test goes only to the administrator who asked, five an hour at most', () => {
  sql('delete from proj_mmd.alert_emails');
  assert.throws(() => as('ops', 'select proj_mmd.test_alert_email()'), /Only an administrator/);
  as('admin', 'select proj_mmd.test_alert_email()');
  assert.deepEqual(take(key).map((w) => [w.email, w.items]), [['admin@mmd.example', [{ kind: 'test', n: 1 }]]]);
  for (let i = 0; i < 4; i++) as('admin', 'select proj_mmd.test_alert_email()');
  assert.throws(() => as('admin', 'select proj_mmd.test_alert_email()'), /five tests/);
});

test('a broken queue never stops a request or its alert', () => {
  sql('alter table proj_mmd.alert_emails rename to moved');
  const before = Number(sql('select count(*) from proj_mmd.team_alerts'));
  sql('insert into proj_mmd.inquiries (name) values (null)');
  assert.equal(Number(sql('select count(*) from proj_mmd.team_alerts')), before + 3);
  sql('alter table proj_mmd.moved rename to alert_emails');
});

test('the database and the page put each alert under the same tick', () => {
  for (const k of ['request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack', 'follow_up', 'exclusion']) assert.equal(sql(`select proj_mmd.alert_email_group('${k}')`), emailGroup(k));
});

test('turning it off closes the key, and the rollback leaves the bell working', () => {
  as('admin', 'select proj_mmd.stop_alert_emails()');
  assert.throws(() => take(key), /invalid key/);
  sql(file('rollback', '20261230050000_alert_emails'));
  const before = Number(sql('select count(*) from proj_mmd.team_alerts'));
  sql('insert into proj_mmd.inquiries (name) values (null)');
  assert.equal(Number(sql('select count(*) from proj_mmd.team_alerts')), before + 3);
});
