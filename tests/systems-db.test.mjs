import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/** Runs the four systems steps on a throwaway PostgreSQL: Docker, or the empty database in TEST_DATABASE_URL. */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-systems-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const HUB = '20261230080000_systems_hub'; const LIST = '20261230080100_systems_mmd_list'; const ADP = '20261230080200_systems_add_adp'; const MORE = '20261230080300_systems_courses_microsoft';
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4', nobody: '00000000-0000-4000-8000-0000000000a5' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
const CARE = '5e000000-0000-4000-8000-000000000001';
const LOG = file('migrations', '20261230020000_access_and_log').match(/create or replace function proj_mmd\.trg_log_change\(\)[\s\S]*?end \$\$;/)[0];

before(async () => {
  if (!url) {
    run('docker', ['run', '-d', '--rm', '--name', container, '-e', 'POSTGRES_PASSWORD=x', 'postgres:16-alpine']);
    started = true;
    for (let i = 0; ; i++) { try { sql('select 1'); break; } catch (e) { if (i > 40) throw e; await delay(500); } }
  }
  sql(`
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    create schema auth; create schema proj_mmd;
    grant usage on schema auth, proj_mmd to authenticated, anon;
    alter default privileges in schema proj_mmd grant all on tables to anon, authenticated; -- as Supabase does
    create table auth.users (id uuid primary key);
    insert into auth.users values ${Object.values(U).map((u) => `('${u}')`).join(',')};
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$ select coalesce(current_setting('test.team_role', true) = any(roles), false) $$;
    create table proj_mmd.activity_log (id uuid primary key default gen_random_uuid(), actor_id uuid, verb text not null, entity_type text, entity_id uuid, meta jsonb not null default '{}', created_at timestamptz not null default now());
    ${LOG}
  `);
  for (let i = 0; i < 2; i++) for (const f of [HUB, LIST, ADP, MORE]) sql(file('migrations', f)); // twice, to show it is safe to run again
});
after(() => { if (started) run('docker', ['stop', container]); });

test('MMD’s six are there, marked to check, and every connection leads somewhere', () => {
  assert.equal(sql('select string_agg(name, \', \' order by position) from proj_mmd.systems where to_check'), 'Carecenta, HHAeXchange, NJMMIS, ADP, College of Direct Support, Microsoft 365');
  assert.equal(sql("select color from proj_mmd.systems where name = 'ADP'"), '#1e3a8a');
  assert.equal(sql("select count(*) from proj_mmd.systems s, jsonb_array_elements(s.links) l where not exists (select 1 from proj_mmd.systems t where t.id::text = l ->> 'to')"), '0');
  assert.equal(sql('select count(*) from proj_mmd.activity_log'), '0');
});

test('everyone on the team reads, only operations writes, strangers see nothing', () => {
  for (const r of ['admin', 'ops', 'leadership', 'viewer']) assert.equal(as(r, 'select count(*) from proj_mmd.systems'), '6', r);
  assert.equal(as('nobody', 'select count(*) from proj_mmd.systems'), '0');
  refused(() => sql('begin; set local role anon; select * from proj_mmd.systems; commit;'));
  const add = "insert into proj_mmd.systems (name, url, purpose) values ('X', 'https://x.example/', 'Y')";
  refused(() => as('viewer', add)); refused(() => as('leadership', add));
  assert.equal(as('viewer', `with u as (update proj_mmd.systems set name = 'Z' returning 1) select count(*) from u`), '0');
  as('ops', add);
  refused(() => as('admin', 'delete from proj_mmd.systems'));
  assert.equal(sql("select actor_id || ' ' || verb || ' ' || entity_type from proj_mmd.activity_log"), `${U.ops} added system`);
});

test('notes carry who wrote them and cannot be reworded', () => {
  as('ops', `insert into proj_mmd.system_notes (system_id, body) values ('${CARE}', 'Call support before 5')`);
  assert.equal(sql('select author from proj_mmd.system_notes'), U.ops);
  refused(() => as('ops', `insert into proj_mmd.system_notes (system_id, body, author) values ('${CARE}', 'x', '${U.admin}')`));
  refused(() => as('viewer', `insert into proj_mmd.system_notes (system_id, body) values ('${CARE}', 'x')`));
  refused(() => as('admin', "update proj_mmd.system_notes set body = 'changed'"));
  refused(() => as('admin', 'delete from proj_mmd.system_notes'));
  assert.throws(() => as('ops', `insert into proj_mmd.system_notes (system_id, body) values ('${CARE}', 'SSN 123-45-6789')`), /check constraint/);
  as('admin', 'update proj_mmd.system_notes set archived_at = now()');
  assert.equal(as('viewer', 'select count(*) from proj_mmd.system_notes where archived_at is not null'), '1');
});

test('the database refuses addresses and pictures from anywhere else', () => {
  for (const [col, v] of [['url', 'http://x.example'], ['url', 'javascript:alert(1)'], ['logo', 'https://x.example/a.png'], ['logo', 'data:image/svg+xml;base64,AAAA'], ['picture', '/images/other.png'], ['color', 'red'], ['links', '{}']]) {
    assert.throws(() => as('admin', `update proj_mmd.systems set ${col} = '${v}' where id = '${CARE}'`), /check constraint/, `${col} ${v}`);
  }
});

test('undoing keeps what people wrote and closes the door, and it can run again', () => {
  as('ops', "update proj_mmd.systems set purpose = 'Our wording' where name = 'NJMMIS'");
  sql(file('rollback', MORE));
  assert.equal(sql("select string_agg(name, ', ' order by name) from proj_mmd.systems"), 'ADP, Carecenta, HHAeXchange, NJMMIS, X', 'the two new ones go alone');
  sql(file('rollback', ADP));
  assert.equal(sql("select string_agg(name, ', ' order by name) from proj_mmd.systems"), 'Carecenta, HHAeXchange, NJMMIS, X', 'ADP goes alone');
  sql(file('rollback', LIST));
  assert.equal(sql("select string_agg(name, ', ' order by name) from proj_mmd.systems"), 'Carecenta, NJMMIS, X', 'only the untouched one goes');
  sql(file('rollback', HUB));
  refused(() => as('admin', 'select * from proj_mmd.systems'));
  refused(() => as('admin', 'select * from proj_mmd.system_notes'));
  refused(() => as('admin', 'update proj_mmd.system_notes set archived_at = null'));
  for (const f of [HUB, LIST, ADP, MORE]) sql(file('migrations', f));
  assert.equal(as('viewer', 'select count(*) from proj_mmd.systems'), '7');
  assert.equal(sql("select purpose from proj_mmd.systems where name = 'NJMMIS'"), 'Our wording');
});
