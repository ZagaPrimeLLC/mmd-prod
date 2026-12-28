-- Staff records the office can edit, and College of Direct Support (CDS)
-- secondary access tracking.
--
-- Employment details only. A CDS learner ID ends in the last four digits of a
-- Social Security number, so there is no column for it here and there must not
-- be one. It belongs in the employee file and in the request email, nowhere else.
--
-- Apply this BEFORE deploying the pages that read it.

-- ─── Employees: the dates the reminders run on ─────────────────────────────

alter table proj_mmd.employees
  add column if not exists approved_on   date,
  add column if not exists ended_on      date,
  add column if not exists step          text,
  add column if not exists step_owner_id uuid references auth.users(id) on delete set null,
  add column if not exists is_example    boolean not null default false;

alter table proj_mmd.employees drop constraint if exists employees_step_check;
alter table proj_mmd.employees add constraint employees_step_check
  check (step is null or step in ('approved', 'checks', 'cds', 'courses', 'cpr', 'orientation', 'ready'));

-- example.com is reserved for made up addresses, so nobody real can match.
-- This only labels the records. An administrator removes them from the page.
update proj_mmd.employees set is_example = true where email ilike '%@example.com';

-- ─── CDS access: one row per person, facts only ────────────────────────────
-- The status shown on screen is worked out from these dates (src/lib/crm/cds.ts
-- and cds_status below), so the two can never disagree with each other.

create table if not exists proj_mmd.cds_access (
  employee_id          uuid primary key references proj_mmd.employees(id) on delete cascade,
  prior_login          text check (prior_login in ('yes', 'no', 'not_sure')),
  other_agency         text check (char_length(other_agency) <= 120),
  requested_on         date,
  granted_on           date,
  removal_requested_on date,
  updated_by           uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at           timestamptz not null default now(),
  constraint cds_access_granted_after_request
    check (granted_on is null or requested_on is null or granted_on >= requested_on)
);

create or replace function proj_mmd.trg_cds_access_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists cds_access_touch on proj_mmd.cds_access;
create trigger cds_access_touch before insert or update on proj_mmd.cds_access
  for each row execute function proj_mmd.trg_cds_access_touch();

alter table proj_mmd.cds_access enable row level security;
revoke all on proj_mmd.cds_access from public, anon, authenticated;
grant select, insert, update on proj_mmd.cds_access to authenticated;

drop policy if exists cds_access_read on proj_mmd.cds_access;
create policy cds_access_read on proj_mmd.cds_access for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists cds_access_add on proj_mmd.cds_access;
create policy cds_access_add on proj_mmd.cds_access for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists cds_access_edit on proj_mmd.cds_access;
create policy cds_access_edit on proj_mmd.cds_access for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- The staff and training pages were view only. Operations can now edit them.
grant select, insert, update on proj_mmd.employees, proj_mmd.trainings to authenticated;
drop policy if exists employees_office_edit on proj_mmd.employees;
create policy employees_office_edit on proj_mmd.employees for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists employees_office_add on proj_mmd.employees;
create policy employees_office_add on proj_mmd.employees for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists trainings_office_add on proj_mmd.trainings;
create policy trainings_office_add on proj_mmd.trainings for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists trainings_office_edit on proj_mmd.trainings;
create policy trainings_office_edit on proj_mmd.trainings for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- ─── Remove the example people, and only those ─────────────────────────────

create or replace function proj_mmd.remove_example_staff() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not proj_mmd.has_role('mmd', array['admin']) then
    raise exception 'Only an administrator can remove the example records.';
  end if;
  delete from proj_mmd.trainings   where employee_id in (select id from proj_mmd.employees where is_example);
  delete from proj_mmd.assignments where employee_id in (select id from proj_mmd.employees where is_example);
  delete from proj_mmd.employees   where is_example;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function proj_mmd.remove_example_staff() from public, anon;
grant execute on function proj_mmd.remove_example_staff() to authenticated;

-- ─── The daily check ───────────────────────────────────────────────────────

create or replace function proj_mmd.add_business_days(p_from date, p_days integer) returns date
language sql immutable set search_path = '' as $$
  select d::date from generate_series(p_from + 1, p_from + p_days * 2 + 7, interval '1 day') d
  where extract(isodow from d) < 6 order by d offset p_days - 1 limit 1
$$;

create or replace function proj_mmd.cds_status(e proj_mmd.employees, a proj_mmd.cds_access, p_today date) returns text
language sql stable set search_path = '' as $$
  select case
    when a.removal_requested_on is not null then 'removed'
    when e.ended_on <= p_today and (a.requested_on is not null or a.granted_on is not null) then 'removal_due'
    when a.granted_on is not null   then 'granted'
    when a.requested_on is not null then 'requested'
    when a.prior_login = 'yes'      then 'needed'
    when a.prior_login = 'no'       then 'not_needed'
    else 'not_checked'
  end
$$;

-- What is due today, one row per person. Same rules as cdsAlert() in cds.ts;
-- tests/staff-cds-db.test.mjs checks that the two agree.
create or replace function proj_mmd.cds_due(p_today date)
returns table (employee_id uuid, kind text, due_on date, late boolean)
language sql stable set search_path = '' as $$
  with s as (
    select e.id, e.employment, e.ended_on, a.requested_on,
           proj_mmd.cds_status(e, a, p_today) as status,
           coalesce(e.approved_on, e.start_date, (e.created_at at time zone 'America/New_York')::date) as base
    from proj_mmd.employees e left join proj_mmd.cds_access a on a.employee_id = e.id
  ), d as (
    select id, base, ended_on,
      case when status = 'removal_due' then 'remove'
           when employment not in ('onboarding', 'active') or coalesce(ended_on <= p_today, false) then null
           when status = 'not_checked' then 'check'
           when status = 'needed'      then 'send'
           when status = 'requested'   then 'chase' end as kind,
      case when status = 'removal_due' then ended_on
           when status = 'requested'   then proj_mmd.add_business_days(requested_on, 3)
           else base end as due_on
    from s
  )
  select id, kind, due_on,
         case when kind = 'remove' then p_today >= ended_on + 7 else p_today >= base + 7 end
  from d where kind is not null and due_on <= p_today
$$;
revoke all on function proj_mmd.cds_due(date) from public, anon;
grant execute on function proj_mmd.cds_due(date) to authenticated;

-- One card on the Operations board carries the counts. No names, because more
-- people read the board than read staff records.
alter table proj_mmd.tasks add column if not exists source_key text;
create unique index if not exists tasks_source_key on proj_mmd.tasks (source_key) where source_key is not null;

-- Kelvin owns the CDS follow up card. Matched by name on the team, so no login
-- detail sits in this file. No match, or more than one, leaves it unassigned.
create or replace function proj_mmd.cds_card_owner() returns uuid
language sql stable set search_path = '' as $$
  select case when count(*) = 1 then (array_agg(tr.user_id))[1] end
  from proj_mmd.team_roles tr left join proj_mmd.profiles p on p.id = tr.user_id
  where tr.role in ('admin', 'ops') and p.display_name ~* '^kelvin\M'
$$;
revoke all on function proj_mmd.cds_card_owner() from public, anon, authenticated;

create or replace function proj_mmd.run_cds_check() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  n_check int; n_send int; n_chase int; n_remove int; n_late int; n int;
  v_task uuid; v_board uuid; v_title text; v_notes text;
begin
  -- The schedule runs with no signed in user. Anyone signed in must be on the team.
  if (select auth.uid()) is not null and not proj_mmd.has_role('mmd', array['admin', 'ops']) then
    raise exception 'Only the operations team can run the check.';
  end if;

  -- Runs after every save as well as each morning, so take turns.
  perform pg_advisory_xact_lock(hashtext('proj_mmd.run_cds_check'));

  select count(*) filter (where kind = 'check'), count(*) filter (where kind = 'send'),
         count(*) filter (where kind = 'chase'), count(*) filter (where kind = 'remove'),
         count(*) filter (where late), count(*)
    into n_check, n_send, n_chase, n_remove, n_late, n
    from proj_mmd.cds_due(v_today);

  select id into v_task from proj_mmd.tasks where source_key = 'cds_check' for update;

  if n = 0 then
    update proj_mmd.tasks set stage = 'done', status = 'done', completed_at = now(), updated_at = now()
      where id = v_task and stage <> 'done';
  else
    v_title := 'CDS follow ups due: ' || n || case when n = 1 then ' person' else ' people' end;
    v_notes := concat_ws(E'\n',
      'Ask if they have a CDS login: ' || n_check,
      'Send the secondary access request: ' || n_send,
      'No answer after 3 business days: ' || n_chase,
      'Ask CDS to remove access: ' || n_remove,
      'Late: ' || n_late,
      'Open People, then CDS access, to see who. Updated by the daily check.');
    if v_task is null then
      select id into v_board from proj_mmd.boards where key = 'operations' and not archived;
      if v_board is null then return jsonb_build_object('due', n, 'late', n_late, 'card', false); end if;
      insert into proj_mmd.tasks (title, notes, work_type, priority, stage, position, owner_id, source_key)
        values (v_title, v_notes, 'task', case when n_late > 0 then 'high' else 'normal' end, 'todo',
                (extract(epoch from now()) * 1000)::bigint, proj_mmd.cds_card_owner(), 'cds_check')
        returning id into v_task;
      insert into proj_mmd.board_items (board_id, task_id, position)
        values (v_board, v_task, (extract(epoch from now()) * 1000)::bigint);
    else
      -- Finished work reopens. A card someone has moved along keeps its column,
      -- and one handed to somebody else stays theirs.
      update proj_mmd.tasks set
        owner_id = coalesce(owner_id, proj_mmd.cds_card_owner()),
        title = v_title, notes = v_notes,
        priority = case when n_late > 0 then 'high' else 'normal' end,
        status = 'open', completed_at = null, updated_at = now(),
        stage = case when stage = 'done' then 'todo' else stage end
        where id = v_task;
    end if;
  end if;
  return jsonb_build_object('due', n, 'late', n_late, 'card', v_task is not null);
end $$;
revoke all on function proj_mmd.run_cds_check() from public, anon;
grant execute on function proj_mmd.run_cds_check() to authenticated;

-- 12:00 UTC is 7 AM in New Jersey, 8 AM in summer.
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available here (%). Schedule run_cds_check another way.', sqlerrm;
    return;
  end;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_cds_check';
  perform cron.schedule('mmd_cds_check', '0 12 * * *', $c$ select proj_mmd.run_cds_check() $c$);
end $$;
