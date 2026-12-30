import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

/**
 * Runs every December 29 and 30 step in order, undoes them all in reverse, then
 * runs them again. Each suite undoes only its own step, which misses undo files
 * that trip over a later one. Needs an empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const dir = (kind) => new URL(`../supabase/${kind}/`, import.meta.url);
const sql = (text) => execFileSync('psql', [url, '-X', '-v', 'ON_ERROR_STOP=1', '-Atq'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const steps = readdirSync(dir('migrations')).filter((f) => f >= '20261229190000' && f < '20261230090000').sort();
const run = (kind, files) => files.forEach((f) => sql(readFileSync(new URL(f, dir(kind)), 'utf8')));

test('every step can be undone in reverse and run again', { skip: !url && 'no TEST_DATABASE_URL' }, () => {
  sql(`
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    create schema auth; create schema proj_mmd; create schema storage; create schema net;
    grant usage on schema auth, proj_mmd, storage to authenticated, anon;
    alter default privileges in schema proj_mmd grant all on tables to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000)
      returns bigint language sql as $$ select 1::bigint $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key, bucket_id text, name text);
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$ select true $$;
    create function proj_mmd.add_business_days(p_from date, p_days integer) returns date language sql immutable as $$ select p_from + p_days $$;
    create table proj_mmd.team_roles (user_id uuid primary key, role text not null, updated_at timestamptz);
    create table proj_mmd.inquiries (id uuid primary key, name text, message text, service_interested text, status text not null default 'new', created_at timestamptz not null default now(), handled_at timestamptz, handled_by uuid);
    create table proj_mmd.bookings (id uuid primary key, name text, status text not null default 'requested', created_at timestamptz not null default now(), handled_at timestamptz, handled_by uuid);
    create table proj_mmd.applicants (id uuid primary key, name text, email text, source text, created_at timestamptz not null default now());
    create table proj_mmd.applications (id uuid primary key, applicant_id uuid references proj_mmd.applicants(id), stage text not null default 'new', created_at timestamptz not null default now());
    create table proj_mmd.employees (id uuid primary key, full_name text not null, email text, job_title text, employment text not null default 'active', start_date date, ended_on date);
    create table proj_mmd.trainings (id uuid primary key, employee_id uuid references proj_mmd.employees(id), name text, status text not null default 'assigned', completed_on date, expires_on date, due_on date);
    create table proj_mmd.assignments (id uuid primary key, employee_id uuid references proj_mmd.employees(id), status text not null default 'draft', due_on date, created_at timestamptz not null default now());
    create table proj_mmd.cds_access (employee_id uuid primary key references proj_mmd.employees(id), prior_login text);
    create table proj_mmd.contacts (id uuid primary key, full_name text);
    create table proj_mmd.activity_log (id uuid primary key default gen_random_uuid(), actor_id uuid, verb text not null, entity_type text, entity_id uuid, meta jsonb not null default '{}', created_at timestamptz not null default now());
  `);
  assert.equal(steps.length, 14);
  run('migrations', steps);
  run('rollback', [...steps].reverse());
  assert.equal(sql("select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'proj_mmd'::regnamespace and tgname in ('log_change', 'queue_alert_email')"), '0');
  assert.equal(sql("select count(*) from information_schema.role_table_grants where table_schema = 'proj_mmd' and grantee in ('anon', 'authenticated') and table_name in ('library_documents', 'daily_reports', 'exclusion_checks', 'contact_log', 'staff_licenses', 'training_types', 'site_visits', 'site_events', 'systems', 'system_notes')"), '0');
  run('migrations', steps);
});
