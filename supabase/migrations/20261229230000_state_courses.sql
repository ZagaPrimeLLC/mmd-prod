-- Deadlines for the state's required courses, worked out from the start date.
--
-- A finished course is a row on the training list with its course key set, so
-- there is one list of training and not two. Deadlines are worked out, never
-- stored: change the start date and they move.
--
-- Needs 20261229220000_staff_licenses.sql. Apply this BEFORE deploying the pages that read it.

-- Null means go by the job title: direct support staff take the state courses.
alter table proj_mmd.employees add column if not exists state_courses boolean;
alter table proj_mmd.trainings add column if not exists course text;
create index if not exists trainings_course on proj_mmd.trainings (employee_id, course) where course is not null;

-- Records already typed on the training list. Same names as courseFromName() in src/lib/crm/courses.ts.
update proj_mmd.trainings set course = case
  when name ~* 'failure to report'     then 'failure_to_report'
  when name ~* 'abuse.*neglect'        then 'pane'
  when name ~* 'danielle'              then 'danielles_law'
  when name ~* 'komninos'              then 'komninos'
  when name ~* 'incident reporting'    then 'incident_reporting'
  when name ~* 'universal precautions' then 'universal_precautions'
  when name ~* 'hipaa'                 then 'hipaa'
end where course is null;

-- The last mark each person's course was told at: 14, 3, or 0 once it is late.
create table if not exists proj_mmd.course_reminders (
  employee_id uuid not null references proj_mmd.employees(id) on delete cascade,
  course      text not null,
  due_on      date not null,
  mark        integer not null,
  primary key (employee_id, course)
);
alter table proj_mmd.course_reminders enable row level security;
revoke all on proj_mmd.course_reminders from public, anon, authenticated;

-- The day a late onboarding pack was told, by the due date it had.
alter table proj_mmd.assignments add column if not exists late_told date;

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack'));

create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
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

-- Late, or due within 14 days. Same rules as courseDue() in src/lib/crm/courses.ts;
-- tests/courses-db.test.mjs checks that the two agree.
create or replace function proj_mmd.course_due(p_today date)
returns table (employee_id uuid, course text, due_on date, mark integer)
language sql stable set search_path = '' as $$
  with list (key, days, yearly) as (values
    ('danielles_law', -1, false), ('komninos', -1, false), ('incident_reporting', -1, false), ('orientation', -1, false),
    ('failure_to_report', 60, false), ('pane', 60, false), ('life_threatening', 60, false), ('basic_safety', 60, false),
    ('specialized', 60, false), ('fire', 60, true), ('documentation', 60, false),
    ('universal_precautions', 90, true), ('professionalism', 90, false), ('intro_dd', 90, false), ('person_centered', 90, false),
    ('hipaa', 90, false), ('families', 90, false), ('rights', 90, false), ('hcbs', 90, false),
    ('health_wellness', 120, false), ('cultural', 120, false), ('behavior', 120, false), ('dual_diagnosis', 120, false),
    ('trauma', 180, false), ('communicate', 180, false),
    ('medication', null, false), ('med_practicum', null, true), ('behavior_plans', null, false), ('crisis', null, false)
  ), staff as (
    select id, employment, start_date from proj_mmd.employees
    where employment in ('onboarding', 'active') and coalesce(ended_on > p_today, true)
      and coalesce(state_courses, job_title ~* 'direct support|\mdsp\M', false)
  ), finished as (
    select t.employee_id, t.course, max(t.completed_on) as completed_on from proj_mmd.trainings t
    where t.course is not null and t.completed_on is not null group by 1, 2
  ), due as (
    select s.id, l.key,
      case
        when f.completed_on is not null then case when l.yearly then (f.completed_on + interval '1 year')::date end
        when l.days is null then null
        when l.key = 'failure_to_report' and (s.start_date < '2027-01-01' or (s.start_date is null and s.employment = 'active')) then date '2026-12-31'
        when s.start_date >= '2026-07-01' then s.start_date + l.days
      end as due_on
    from staff s cross join list l left join finished f on f.employee_id = s.id and f.course = l.key
  )
  select id, key, due_on, case when due_on < p_today then 0 when due_on <= p_today + 3 then 3 else 14 end
  from due where due_on <= p_today + 14
$$;
revoke all on function proj_mmd.course_due(date) from public, anon;
grant execute on function proj_mmd.course_due(date) to authenticated;

-- Each course is told once at 14 days, once at 3, and once when it is late.
-- A new due date starts it again. Onboarding packs are told once, when they pass their due date.
create or replace function proj_mmd.run_course_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  n_courses integer;
  n_packs integer;
begin
  with told as (
    insert into proj_mmd.course_reminders as r (employee_id, course, due_on, mark)
    select d.employee_id, d.course, d.due_on, d.mark from proj_mmd.course_due(v_today) d
    on conflict (employee_id, course) do update set due_on = excluded.due_on, mark = excluded.mark
      where r.due_on <> excluded.due_on or excluded.mark < r.mark
    returning 1
  ) select count(*) into n_courses from told;
  if n_courses > 0 then perform proj_mmd.raise_alert('course', null, n_courses, true); end if;

  with told as (
    update proj_mmd.assignments a set late_told = a.due_on
    where a.status in ('sent', 'in_progress') and a.due_on < v_today and a.late_told is distinct from a.due_on
    returning 1
  ) select count(*) into n_packs from told;
  if n_packs > 0 then perform proj_mmd.raise_alert('pack', null, n_packs, true); end if;
  return n_courses + n_packs;
end $$;
revoke all on function proj_mmd.run_course_check() from public, anon, authenticated;

-- 12:20 UTC is 7:20 AM in New Jersey, 8:20 AM in summer, after the license check.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_course_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_course_check';
  perform cron.schedule('mmd_course_check', '20 12 * * *', $c$ select proj_mmd.run_course_check() $c$);
end $$;
notify pgrst, 'reload schema';
