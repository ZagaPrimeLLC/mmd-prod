-- Tells the team when a request comes in from the website, and each weekday
-- morning when one has waited longer than the one business day the site promises.
--
-- An alert holds a kind, a count and which record to open. It never holds a
-- name, a message or anything else a visitor typed.
--
-- Apply this BEFORE deploying the pages that read it.

create table if not exists proj_mmd.team_alerts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('request', 'booking', 'application', 'unanswered', 'license')),
  about      uuid,
  n          integer not null default 1 check (n > 0),
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists team_alerts_user on proj_mmd.team_alerts (user_id, created_at desc);

alter table proj_mmd.team_alerts enable row level security;
revoke all on proj_mmd.team_alerts from public, anon, authenticated;
grant select on proj_mmd.team_alerts to authenticated;
grant update (read_at) on proj_mmd.team_alerts to authenticated;

drop policy if exists team_alerts_own_read on proj_mmd.team_alerts;
create policy team_alerts_own_read on proj_mmd.team_alerts for select to authenticated
  using (user_id = (select auth.uid()) and proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists team_alerts_own_mark on proj_mmd.team_alerts;
create policy team_alerts_own_mark on proj_mmd.team_alerts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- One alert each. An alert about one record gets its own row. A counted one
-- (p_about is null) updates the unread row instead of piling up: p_add adds to
-- its count, otherwise the count is replaced.
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

-- A request must be saved even if its alert cannot be.
create or replace function proj_mmd.trg_alert_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if tg_table_name = 'applications' then
      -- Somebody signed in is importing or adding these, so they already know.
      if (select auth.uid()) is null then perform proj_mmd.raise_alert('application', null, 1, true); end if;
    else
      perform proj_mmd.raise_alert(case tg_table_name when 'bookings' then 'booking' else 'request' end, new.id, 1);
    end if;
  exception when others then
    raise warning 'alert not raised for %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;
revoke all on function proj_mmd.trg_alert_new() from public, anon, authenticated;

drop trigger if exists alert_new_inquiry on proj_mmd.inquiries;
create trigger alert_new_inquiry after insert on proj_mmd.inquiries for each row execute function proj_mmd.trg_alert_new();
drop trigger if exists alert_new_booking on proj_mmd.bookings;
create trigger alert_new_booking after insert on proj_mmd.bookings for each row execute function proj_mmd.trg_alert_new();
drop trigger if exists alert_new_application on proj_mmd.applications;
create trigger alert_new_application after insert on proj_mmd.applications for each row execute function proj_mmd.trg_alert_new();

-- ─── When each request was first answered ──────────────────────────────────

alter table proj_mmd.inquiries add column if not exists answered_at timestamptz;
alter table proj_mmd.bookings  add column if not exists answered_at timestamptz;

create or replace function proj_mmd.trg_answered() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('new', 'requested') then new.answered_at := null;
  elsif tg_op = 'UPDATE' and old.status in ('new', 'requested') then new.answered_at := now();
  elsif tg_op = 'UPDATE' then new.answered_at := old.answered_at;
  else new.answered_at := null;
  end if;
  return new;
end $$;
drop trigger if exists answered on proj_mmd.inquiries;
create trigger answered before insert or update on proj_mmd.inquiries for each row execute function proj_mmd.trg_answered();
drop trigger if exists answered on proj_mmd.bookings;
create trigger answered before insert or update on proj_mmd.bookings for each row execute function proj_mmd.trg_answered();

-- ─── The morning check ─────────────────────────────────────────────────────

-- One business day later at the same time of day in New Jersey. Same rule as
-- replyLate() in src/lib/crm/alerts.ts; tests/request-alerts-db.test.mjs checks
-- that the two agree.
create or replace function proj_mmd.reply_due(p_from timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (proj_mmd.add_business_days((p_from at time zone 'America/New_York')::date, 1)
          + (p_from at time zone 'America/New_York')::time) at time zone 'America/New_York'
$$;

create or replace function proj_mmd.run_request_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_late integer;
begin
  select (select count(*) from proj_mmd.inquiries
           where status = 'new' and created_at > now() - interval '30 days' and proj_mmd.reply_due(created_at) < now())
       + (select count(*) from proj_mmd.bookings
           where status = 'requested' and created_at > now() - interval '30 days' and proj_mmd.reply_due(created_at) < now())
    into v_late;
  if v_late > 0 then perform proj_mmd.raise_alert('unanswered', null, v_late); end if;
  delete from proj_mmd.team_alerts where created_at < now() - interval '90 days';
  return v_late;
end $$;
revoke all on function proj_mmd.run_request_check() from public, anon, authenticated;

-- 13:00 UTC is 8 AM in New Jersey, 9 AM in summer. Weekdays only.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_request_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_request_check';
  perform cron.schedule('mmd_request_check', '0 13 * * 1-5', $c$ select proj_mmd.run_request_check() $c$);
end $$;
notify pgrst, 'reload schema';
