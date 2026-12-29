-- Follow up dates for job applicants and website requests, and a log of who was
-- contacted. Applicants were view only until now: operations could not move one
-- to the next stage. This lets them.
--
-- The log keeps how someone was contacted and what came of it. There is no
-- column for what was said, and there must not be one.
--
-- Needs 20261229230000_state_courses.sql. Apply this BEFORE deploying the pages that read it.

alter table proj_mmd.applications
  add column if not exists follow_up_on     date,
  add column if not exists last_contact_at  timestamptz,
  add column if not exists contact_attempts integer not null default 0,
  add column if not exists archive_reason   text;
alter table proj_mmd.inquiries
  add column if not exists follow_up_on     date,
  add column if not exists last_contact_at  timestamptz,
  add column if not exists contact_attempts integer not null default 0;

create table if not exists proj_mmd.contact_log (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid references proj_mmd.applications(id) on delete cascade,
  inquiry_id     uuid references proj_mmd.inquiries(id) on delete cascade,
  how            text not null check (how in ('call', 'text', 'email', 'in_person')),
  outcome        text not null check (outcome in ('reached', 'left_message', 'no_answer')),
  by_user        uuid default auth.uid() references auth.users(id) on delete set null,
  at             timestamptz not null default now(),
  check (num_nonnulls(application_id, inquiry_id) = 1)
);
create index if not exists contact_log_application on proj_mmd.contact_log (application_id, at desc) where application_id is not null;
create index if not exists contact_log_inquiry on proj_mmd.contact_log (inquiry_id, at desc) where inquiry_id is not null;

alter table proj_mmd.contact_log enable row level security;
revoke all on proj_mmd.contact_log from public, anon, authenticated;
grant select on proj_mmd.contact_log to authenticated;
-- by_user and at fill themselves in, so nobody can log a call as somebody else.
grant insert (application_id, inquiry_id, how, outcome) on proj_mmd.contact_log to authenticated;
drop policy if exists contact_log_read on proj_mmd.contact_log;
create policy contact_log_read on proj_mmd.contact_log for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists contact_log_add on proj_mmd.contact_log;
create policy contact_log_add on proj_mmd.contact_log for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- The log keeps the count and the last contact right, whoever writes to it.
create or replace function proj_mmd.trg_contact_logged() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update proj_mmd.applications set contact_attempts = contact_attempts + 1, last_contact_at = new.at where id = new.application_id;
  update proj_mmd.inquiries set contact_attempts = contact_attempts + 1, last_contact_at = new.at where id = new.inquiry_id;
  return null;
end $$;
revoke all on function proj_mmd.trg_contact_logged() from public, anon, authenticated;
drop trigger if exists contact_logged on proj_mmd.contact_log;
create trigger contact_logged after insert on proj_mmd.contact_log
  for each row execute function proj_mmd.trg_contact_logged();

grant select, update on proj_mmd.applications to authenticated;
drop policy if exists applications_office_edit on proj_mmd.applications;
create policy applications_office_edit on proj_mmd.applications for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- Everyone new gets a date: the next business day, counted from the day they came in.
create or replace function proj_mmd.trg_first_follow_up() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.follow_up_on is null then
    -- An old application that is imported late is not suddenly overdue.
    new.follow_up_on := greatest(
      proj_mmd.add_business_days((new.created_at at time zone 'America/New_York')::date, 1),
      (now() at time zone 'America/New_York')::date);
  end if;
  return new;
end $$;
drop trigger if exists first_follow_up on proj_mmd.inquiries;
create trigger first_follow_up before insert on proj_mmd.inquiries
  for each row when (new.status = 'new') execute function proj_mmd.trg_first_follow_up();
drop trigger if exists first_follow_up on proj_mmd.applications;
create trigger first_follow_up before insert on proj_mmd.applications
  for each row when (new.stage = 'new') execute function proj_mmd.trg_first_follow_up();

-- What came in during the last two weeks and is still open is due today. Older
-- ones show under No date, so the first morning is not a wall of old names.
update proj_mmd.inquiries set follow_up_on = (now() at time zone 'America/New_York')::date
  where follow_up_on is null and status in ('new', 'contacted', 'qualified') and created_at > now() - interval '14 days';
update proj_mmd.applications set follow_up_on = (now() at time zone 'America/New_York')::date
  where follow_up_on is null and stage in ('new', 'screening', 'ready', 'with_coordinator', 'appointment_set') and created_at > now() - interval '14 days';

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack', 'follow_up'));

create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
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

-- How many follow ups are due today or late, each weekday morning.
create or replace function proj_mmd.run_follow_up_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  n integer;
begin
  select (select count(*) from proj_mmd.applications
          where follow_up_on <= v_today and stage in ('new', 'screening', 'ready', 'with_coordinator', 'appointment_set'))
       + (select count(*) from proj_mmd.inquiries
          where follow_up_on <= v_today and status in ('new', 'contacted', 'qualified')) into n;
  if n > 0 then perform proj_mmd.raise_alert('follow_up', null, n);
  else delete from proj_mmd.team_alerts where kind = 'follow_up' and read_at is null; end if;
  return n;
end $$;
revoke all on function proj_mmd.run_follow_up_check() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_follow_up_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_follow_up_check';
  perform cron.schedule('mmd_follow_up_check', '5 13 * * 1-5', $c$ select proj_mmd.run_follow_up_check() $c$);
end $$;
notify pgrst, 'reload schema';
