import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the cds_emails migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-cds-emails-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name = '20261231190000_cds_emails') => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query, off = '') => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; set local test.off = '${off}'; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
const E = (n) => `e0000000-0000-4000-8000-00000000000${n}`;
const C = (n) => `c0000000-0000-4000-8000-00000000000${n}`;
const add = (id, who = [E(1), E(2)], more = '') => `insert into proj_mmd.cds_emails (id, kind, employee_ids, sent_to, sent_from, signed_by${more ? ', ' + more.split('=')[0] : ''}) values ('${id}', 'request', '{${who}}', 'cds@example.edu', 'office@example.com', 'Kelvin Example'${more ? ', ' + more.split('=')[1] : ''})`;

before(async () => {
  if (!url) {
    run('docker', ['run', '--detach', '--rm', '--pull=never', '--name', container, '--tmpfs', '/var/lib/postgresql/data', '--env', 'POSTGRES_PASSWORD=local-test-only', 'postgres:17-alpine']);
    started = true;
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      try { run('docker', ['exec', container, 'pg_isready', '-U', 'postgres']); ready = true; } catch { await delay(250); }
    }
    await delay(1000);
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
    create function proj_mmd.my_areas_off() returns text[] language sql stable as $$ select string_to_array(coalesce(current_setting('test.off', true), ''), ',') $$;
    create table proj_mmd.employees (id uuid primary key, full_name text not null);
    insert into proj_mmd.employees values ('${E(1)}', 'Avery Example'), ('${E(2)}', 'Blake Example');`);
  sql(file('migrations'));
  sql(file('migrations')); // running it again changes nothing
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

test('a record is made, named from the staff list, finished once and then fixed', () => {
  as('ops', add(C(1), [E(2), E(1)]));
  assert.equal(sql(`select names, status, sent_by from proj_mmd.cds_emails`), `{"Blake Example","Avery Example"}|sending|${U.ops}`);
  as('ops', `update proj_mmd.cds_emails set status = 'sent' where id = '${C(1)}'`);
  assert.equal(sql(`select status, finished_at is not null from proj_mmd.cds_emails`), 'sent|t');
  as('ops', `update proj_mmd.cds_emails set status = 'failed' where id = '${C(1)}'`);
  assert.equal(sql(`select status from proj_mmd.cds_emails`), 'sent');
  assert.throws(() => as('ops', add(C(1))), /duplicate key/);
});

test('nobody can write it as someone else, reword it or delete it', () => {
  refused(() => as('ops', add(C(2), [E(1)], `sent_by='${U.admin}'`)));
  refused(() => as('ops', add(C(2), [E(1)], `status='sent'`)));
  refused(() => as('ops', add(C(2), [E(1)], `names='{AExample0000}'`)));
  refused(() => as('ops', `update proj_mmd.cds_emails set names = '{x}'`));
  refused(() => as('ops', `delete from proj_mmd.cds_emails`));
  as('admin', add(C(3), [E(1)]));
  as('ops', `update proj_mmd.cds_emails set status = 'sent' where id = '${C(3)}'`);
  assert.equal(sql(`select status from proj_mmd.cds_emails where id = '${C(3)}'`), 'sending', 'only the sender can finish it');
});

test('people: on the staff list, each once, 25 at most', () => {
  assert.throws(() => as('ops', add(C(4), [E(9)])), /not on the staff list/);
  assert.throws(() => as('ops', add(C(4), [E(1), E(1)])), /not on the staff list/);
  assert.throws(() => as('ops', add(C(4), Array(26).fill(E(1)))), /not on the staff list|check constraint/);
  assert.throws(() => as('ops', add(C(4), [])), /check constraint/);
});

test('who can see and change what', () => {
  assert.equal(as('leadership', 'select count(*) from proj_mmd.cds_emails'), '2');
  for (const [role, off] of [['viewer', ''], ['ops', 'staff']]) assert.equal(as(role, 'select (select count(*) from proj_mmd.cds_emails) + (select count(*) from proj_mmd.cds_setup)', off), '0');
  for (const [role, off] of [['leadership', ''], ['viewer', ''], ['ops', 'staff']]) refused(() => as(role, add(C(5)), off));
  assert.throws(() => sql('begin; set local role anon; select * from proj_mmd.cds_emails; commit;'), /permission denied/);
  as('ops', `update proj_mmd.cds_setup set send_to = 'new@rutgers.edu' where only_row`);
  as('leadership', `update proj_mmd.cds_setup set send_to = 'other@rutgers.edu' where only_row`);
  assert.equal(sql('select send_to, updated_by from proj_mmd.cds_setup'), `new@rutgers.edu|${U.ops}`);
  assert.throws(() => as('ops', `update proj_mmd.cds_setup set send_to = 'a@b.co,c@d.co' where only_row`), /check constraint/);
});

test('there is nowhere to keep a UserID, a code or the text of the email', () => {
  assert.equal(sql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name = 'cds_emails'`),
    'id,kind,employee_ids,names,sent_to,sent_from,signed_by,status,error,sent_by,created_at,finished_at');
});

test('undo keeps the record, closed to everyone, and it can be put back', () => {
  sql(file('rollback'));
  assert.equal(sql('select count(*) from proj_mmd.cds_emails'), '2');
  refused(() => as('admin', 'select 1 from proj_mmd.cds_emails'));
  sql(file('migrations'));
  assert.equal(as('admin', 'select count(*) from proj_mmd.cds_emails'), '2');
  sql('delete from proj_mmd.cds_emails'); sql(file('rollback'));
  assert.equal(sql(`select to_regclass('proj_mmd.cds_emails') is null and to_regclass('proj_mmd.cds_setup') is null`), 't');
});
