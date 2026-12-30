-- Monthly exclusion checks on five lists, for staff, board members and vendors.
-- Each row says who was checked, on which list, the result, the day and by
-- whom. A row can be corrected, which is logged, but never deleted.
--
-- Needs 20261230020000_access_and_log.sql. Apply this BEFORE deploying the page.

create table if not exists proj_mmd.exclusion_others (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (char_length(full_name) between 1 and 120),
  kind       text not null check (kind in ('board', 'vendor')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists proj_mmd.exclusion_checks (
  id          uuid primary key default gen_random_uuid(),
  month       date not null check (extract(day from month) = 1),
  source      text not null check (source in ('nj_medicaid', 'oig', 'nj_treasury', 'nj_dca', 'nj_doh')),
  -- Restrict, not cascade: the checks have to outlast the person.
  employee_id uuid references proj_mmd.employees(id) on delete restrict,
  other_id    uuid references proj_mmd.exclusion_others(id) on delete restrict,
  result      text not null check (result in ('clear', 'match')),
  checked_on  date not null default (now() at time zone 'America/New_York')::date,
  checked_by  uuid references auth.users(id) on delete set null,
  check (num_nonnulls(employee_id, other_id) = 1),
  constraint exclusion_checks_once unique nulls not distinct (month, source, employee_id, other_id)
);
create index if not exists exclusion_checks_employee on proj_mmd.exclusion_checks (employee_id, month desc) where employee_id is not null;

-- The day and the person fill themselves in, and only the current month can be
-- recorded, so nobody can fill in a month that was missed.
create or replace function proj_mmd.trg_exclusion_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'America/New_York')::date;
begin
  if new.month <> date_trunc('month', v_today)::date or (tg_op = 'UPDATE' and old.month <> new.month) then
    raise exception 'Only this month can be recorded.';
  end if;
  new.checked_on := v_today;
  new.checked_by := auth.uid();
  return new;
end $$;
revoke all on function proj_mmd.trg_exclusion_check() from public, anon, authenticated;
drop trigger if exists exclusion_check on proj_mmd.exclusion_checks;
create trigger exclusion_check before insert or update of month, source, employee_id, other_id, result on proj_mmd.exclusion_checks
  for each row execute function proj_mmd.trg_exclusion_check();
drop trigger if exists log_change on proj_mmd.exclusion_checks;
create trigger log_change after update on proj_mmd.exclusion_checks
  for each row when (old.result is distinct from new.result) execute function proj_mmd.trg_log_change('exclusion_check');

do $$
declare t text;
begin
  foreach t in array array['exclusion_others', 'exclusion_checks'] loop
    execute format('alter table proj_mmd.%I enable row level security', t);
    execute format('revoke all on proj_mmd.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on proj_mmd.%I to authenticated', t);
    execute format('drop policy if exists team_read on proj_mmd.%I', t);
    execute format('create policy team_read on proj_mmd.%I for select to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'', ''leadership'']))', t);
    execute format('drop policy if exists office_add on proj_mmd.%I', t);
    execute format('create policy office_add on proj_mmd.%I for insert to authenticated with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
    execute format('drop policy if exists office_edit on proj_mmd.%I', t);
    execute format('create policy office_edit on proj_mmd.%I for update to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops''])) with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
    execute format('drop policy if exists area_off on proj_mmd.%I', t);
    execute format('create policy area_off on proj_mmd.%I as restrictive for all to authenticated using (not ''staff'' = any((select proj_mmd.my_areas_off())::text[]))', t);
  end loop;
end $$;

-- Same rules as exclusionLeft() in src/lib/crm/exclusions.ts.
create or replace function proj_mmd.exclusion_left(p_today date) returns integer
language sql stable security definer set search_path = '' as $$
  with people as (
    select e.id, false as other, e.start_date from proj_mmd.employees e
     where e.employment in ('onboarding', 'active') and (e.ended_on is null or e.ended_on > p_today)
    union all
    select o.id, true, null from proj_mmd.exclusion_others o where o.active
  )
  select count(*)::integer from people p
   where (select count(distinct c.source) from proj_mmd.exclusion_checks c
           where coalesce(c.employee_id, c.other_id) = p.id and c.month = date_trunc('month', p_today)::date) < 5
     and (extract(day from p_today) >= 20
          or (not p.other and p.start_date <= p_today + 7
              and not exists (select 1 from proj_mmd.exclusion_checks c
                               where coalesce(c.employee_id, c.other_id) = p.id and c.month < date_trunc('month', p_today)::date)));
$$;
revoke all on function proj_mmd.exclusion_left(date) from public, anon, authenticated;

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack', 'follow_up', 'exclusion'));
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up', 'exclusion') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
  v_areas text[] := case when p_kind = 'application' then array['applicants'] when p_kind in ('license', 'course', 'pack', 'exclusion') then array['staff']
                         when p_kind = 'follow_up' then array['requests', 'applicants'] else array['requests'] end;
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
    and (tr.role = 'admin' or not tr.areas_off && v_areas)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

create or replace function proj_mmd.run_exclusion_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := proj_mmd.exclusion_left((now() at time zone 'America/New_York')::date);
begin
  if n > 0 then perform proj_mmd.raise_alert('exclusion', null, n);
  else delete from proj_mmd.team_alerts where kind = 'exclusion' and read_at is null; end if;
  return n;
end $$;
revoke all on function proj_mmd.run_exclusion_check() from public, anon, authenticated;
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_exclusion_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_exclusion_check';
  perform cron.schedule('mmd_exclusion_check', '20 13 * * 1-5', $c$ select proj_mmd.run_exclusion_check() $c$);
end $$;
notify pgrst, 'reload schema';
