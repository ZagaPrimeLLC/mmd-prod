-- Emails the bell's alerts to the people an administrator picks.
--
-- An email holds a kind and a count, like the alert it comes from. The website
-- sends it through Microsoft 365. This part keeps the list of what is waiting,
-- and tells the website when there is something to send.
--
-- Nobody gets an email until an administrator ticks them in Settings and makes
-- the sending key. Apply this BEFORE deploying the pages that read it.

alter table proj_mmd.team_roles add column if not exists email_alerts text[] not null default '{}';
alter table proj_mmd.team_roles drop constraint if exists team_roles_email_alerts;
alter table proj_mmd.team_roles add constraint team_roles_email_alerts check (email_alerts <@ array['new', 'morning']);

create table if not exists proj_mmd.alert_emails (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  alert_id   uuid references proj_mmd.team_alerts(id) on delete cascade,
  kind       text not null,
  n          integer not null default 1 check (n > 0),
  created_at timestamptz not null default now(),
  taken_at   timestamptz,
  tries      integer not null default 0,
  sent_at    timestamptz
);
create index if not exists alert_emails_waiting on proj_mmd.alert_emails (created_at) where sent_at is null;
create index if not exists alert_emails_alert on proj_mmd.alert_emails (alert_id);
create index if not exists alert_emails_person on proj_mmd.alert_emails (user_id, sent_at);
alter table proj_mmd.alert_emails enable row level security;
revoke all on proj_mmd.alert_emails from public, anon, authenticated;

-- One row. The key is kept only as a SHA-256, like the applicant feed keys.
-- One row. Supabase's API refuses an update with no where, so each one says where true.
create table if not exists proj_mmd.alert_email_setup (
  only_row      boolean primary key default true check (only_row),
  send_url      text not null default 'https://crm.mmdcommunitycare.com/api/alert-emails',
  key_hash      text,
  key_made_at   timestamptz,
  last_sent_at  timestamptz,
  last_error    text,
  last_error_at timestamptz
);
insert into proj_mmd.alert_email_setup default values on conflict do nothing;
alter table proj_mmd.alert_email_setup enable row level security;
revoke all on proj_mmd.alert_email_setup from public, anon, authenticated;
grant select (key_made_at, last_sent_at, last_error, last_error_at) on proj_mmd.alert_email_setup to authenticated;
drop policy if exists alert_email_setup_read on proj_mmd.alert_email_setup;
create policy alert_email_setup_read on proj_mmd.alert_email_setup for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin']));

-- Which tick covers which alert. Same list as emailGroup() in src/lib/crm/alert-mail.ts;
-- tests/alert-emails-db.test.mjs checks that the two agree.
create or replace function proj_mmd.alert_email_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case when p_kind in ('request', 'booking', 'application') then 'new' when p_kind = 'test' then 'test' else 'morning' end
$$;

-- ── Telling the website ──
-- The call holds nothing. It only asks the website to come and look, and
-- pg_net sends it after the alert itself is safely saved.
create or replace function proj_mmd.wake_alert_emails() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  if current_setting('proj_mmd.woke', true) = txid_current()::text then return false; end if;
  select send_url into v_url from proj_mmd.alert_email_setup where key_hash is not null;
  if v_url is null or to_regnamespace('net') is null then return false; end if;
  if not exists (select 1 from proj_mmd.alert_emails where sent_at is null and tries < 6 and created_at > now() - interval '1 day') then return false; end if;
  perform set_config('proj_mmd.woke', txid_current()::text, true);
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, timeout_milliseconds := 30000)' using v_url;
  return true;
end $$;
revoke all on function proj_mmd.wake_alert_emails() from public, anon, authenticated;

-- An alert must be raised even if its email cannot be.
create or replace function proj_mmd.trg_queue_alert_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.read_at is null and exists (
      select 1 from proj_mmd.team_roles tr where tr.user_id = new.user_id and tr.role <> 'viewer' and proj_mmd.alert_email_group(new.kind) = any(tr.email_alerts)
    ) and exists (select 1 from proj_mmd.alert_email_setup where key_hash is not null) then
      -- A new count replaces the old one if that has not gone yet.
      delete from proj_mmd.alert_emails where alert_id = new.id and sent_at is null and taken_at is null;
      insert into proj_mmd.alert_emails (user_id, alert_id, kind, n) values (new.user_id, new.id, new.kind, new.n);
      perform proj_mmd.wake_alert_emails();
    end if;
  exception when others then
    raise warning 'alert email not queued: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function proj_mmd.trg_queue_alert_email() from public, anon, authenticated;
drop trigger if exists queue_alert_email on proj_mmd.team_alerts;
create trigger queue_alert_email after insert or update of n, created_at on proj_mmd.team_alerts
  for each row execute function proj_mmd.trg_queue_alert_email();

-- ── What the website calls, with its key ──

create or replace function proj_mmd.check_alert_email_key(p_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_key is null or not exists (select 1 from proj_mmd.alert_email_setup where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')) then
    raise exception 'invalid key' using errcode = '28000';
  end if;
end $$;
revoke all on function proj_mmd.check_alert_email_key(text) from public, anon, authenticated;

-- One row for each person with something waiting. What was read in the CRM in
-- the meantime is left out, and so is anyone who has since lost their tick or
-- their role. Ten emails an hour is the most one person gets; the rest waits
-- and goes as one, so a flood of junk requests cannot fill an inbox.
create or replace function proj_mmd.take_alert_emails(p_key text) returns table (ids uuid[], email text, items jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  perform proj_mmd.check_alert_email_key(p_key);
  return query
  with due as (
    select e.id from proj_mmd.alert_emails e
     where e.sent_at is null and e.tries < 6 and e.created_at > now() - interval '1 day'
       and (e.taken_at is null or e.taken_at < now() - interval '4 minutes')
       and (e.kind = 'test' or (select count(distinct s.sent_at) from proj_mmd.alert_emails s
              where s.user_id = e.user_id and s.sent_at > now() - interval '1 hour') < 10)
       and not exists (select 1 from proj_mmd.team_alerts a where a.id = e.alert_id and a.read_at is not null)
       and exists (select 1 from proj_mmd.team_roles tr where tr.user_id = e.user_id and tr.role <> 'viewer'
                    and (e.kind = 'test' or proj_mmd.alert_email_group(e.kind) = any(tr.email_alerts)))
     order by e.created_at limit 200 for update skip locked
  ), took as (
    update proj_mmd.alert_emails e set taken_at = now(), tries = e.tries + 1 from due where e.id = due.id returning e.*
  ), by_kind as (
    -- Requests are one row each, so they add up. The rest already hold a count.
    select t.user_id, t.kind, array_agg(t.id) as ids, min(t.created_at) as first,
           case when t.kind in ('request', 'booking') then sum(t.n) else max(t.n) end::integer as n
      from took t group by t.user_id, t.kind
  )
  select (select array_agg(x) from by_kind b2, unnest(b2.ids) x where b2.user_id = b.user_id), u.email::text,
         jsonb_agg(jsonb_build_object('kind', b.kind, 'n', b.n) order by b.first, b.kind)
    from by_kind b join auth.users u on u.id = b.user_id
   where u.email is not null
   group by b.user_id, u.email;
end $$;

-- p_put_back is for when nothing could be tried at all, such as Microsoft refusing
-- the website. Those emails wait for the next look without using up a try.
create or replace function proj_mmd.note_alert_emails(p_key text, p_ids uuid[], p_error text default null, p_put_back boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform proj_mmd.check_alert_email_key(p_key);
  if p_error is null then
    update proj_mmd.alert_emails set sent_at = now() where id = any(p_ids) and sent_at is null;
    if found then update proj_mmd.alert_email_setup set last_sent_at = now(), last_error = null, last_error_at = null where true; end if;
  else
    update proj_mmd.alert_email_setup set last_error = left(p_error, 200), last_error_at = now() where true;
    if p_put_back then update proj_mmd.alert_emails set taken_at = null, tries = greatest(tries - 1, 0) where id = any(p_ids) and sent_at is null; end if;
  end if;
end $$;
revoke all on function proj_mmd.take_alert_emails(text), proj_mmd.note_alert_emails(text, uuid[], text, boolean) from public, authenticated;
grant execute on function proj_mmd.take_alert_emails(text), proj_mmd.note_alert_emails(text, uuid[], text, boolean) to anon;

-- ── What an administrator can press ──

create or replace function proj_mmd.make_alert_email_key() returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text := 'mmd_mail_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can make the sending key.'; end if;
  update proj_mmd.alert_email_setup set key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), key_made_at = now(), last_error = null, last_error_at = null where true;
  return v_key;
end $$;

create or replace function proj_mmd.stop_alert_emails() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can stop the emails.'; end if;
  update proj_mmd.alert_email_setup set key_hash = null, key_made_at = null, last_error = null, last_error_at = null where true;
  delete from proj_mmd.alert_emails where sent_at is null;
end $$;

-- To the person who pressed the button, and nobody else.
create or replace function proj_mmd.test_alert_email() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can send a test.'; end if;
  if not exists (select 1 from proj_mmd.alert_email_setup where key_hash is not null) then raise exception 'Make the sending key first.'; end if;
  if (select count(*) from proj_mmd.alert_emails where kind = 'test' and created_at > now() - interval '1 hour') >= 5 then raise exception 'That is five tests in an hour. Try again later.'; end if;
  insert into proj_mmd.alert_emails (user_id, kind) values (auth.uid(), 'test');
  perform proj_mmd.wake_alert_emails();
end $$;
revoke all on function proj_mmd.make_alert_email_key(), proj_mmd.stop_alert_emails(), proj_mmd.test_alert_email() from public, anon;
grant execute on function proj_mmd.make_alert_email_key(), proj_mmd.stop_alert_emails(), proj_mmd.test_alert_email() to authenticated;

-- ── Tries again what did not go, every five minutes ──

create or replace function proj_mmd.run_alert_emails() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from proj_mmd.alert_emails where created_at < now() - interval '30 days';
  return proj_mmd.wake_alert_emails();
end $$;
revoke all on function proj_mmd.run_alert_emails() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  else
    raise notice 'pg_net is not available here, so nothing will tell the website to send.';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_alert_emails another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_alert_emails';
  perform cron.schedule('mmd_alert_emails', '*/5 * * * *', $c$ select proj_mmd.run_alert_emails() $c$);
end $$;
notify pgrst, 'reload schema';
