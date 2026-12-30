-- Licenses and other papers that run out: CPR and First Aid, driver's license,
-- auto insurance, vehicle registration, a professional license if they hold one,
-- and anything else the office names.
--
-- Expiry dates only. No license number, no policy number and no copy: there is
-- no column for them here and there must not be one. Those stay in the employee file.
--
-- Needs 20261229210000_request_alerts.sql. Apply this BEFORE deploying the pages that read it.

-- Null means nobody has asked yet.
alter table proj_mmd.employees add column if not exists drives boolean;

create table if not exists proj_mmd.staff_licenses (
  employee_id uuid not null references proj_mmd.employees(id) on delete cascade,
  -- cpr, drivers_license, auto_insurance, registration, professional, or the name the office gave it.
  kind        text not null check (char_length(kind) between 2 and 60),
  expires_on  date not null,
  checked_on  date,          -- the day someone at the office saw the card or paper
  reminded    integer,       -- the last mark a reminder went out for: 60, 30, 7, or 0 once it ran out
  updated_by  uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (employee_id, kind)
);

create or replace function proj_mmd.trg_staff_licenses_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.employee_id, new.kind, new.expires_on) is distinct from (old.employee_id, old.kind, old.expires_on) then new.reminded := null; end if;
  if tg_op = 'INSERT' or new.expires_on is distinct from old.expires_on or new.checked_on is distinct from old.checked_on then
    new.updated_at := now();
    new.updated_by := (select auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists staff_licenses_touch on proj_mmd.staff_licenses;
create trigger staff_licenses_touch before insert or update on proj_mmd.staff_licenses
  for each row execute function proj_mmd.trg_staff_licenses_touch();

alter table proj_mmd.staff_licenses enable row level security;
revoke all on proj_mmd.staff_licenses from public, anon, authenticated;
grant select, delete on proj_mmd.staff_licenses to authenticated;
grant insert (employee_id, kind, expires_on, checked_on), update (employee_id, kind, expires_on, checked_on) on proj_mmd.staff_licenses to authenticated;

drop policy if exists staff_licenses_read on proj_mmd.staff_licenses;
create policy staff_licenses_read on proj_mmd.staff_licenses for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists staff_licenses_write on proj_mmd.staff_licenses;
create policy staff_licenses_write on proj_mmd.staff_licenses for all to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- CPR dates already on the training list come across, so nobody types them twice.
insert into proj_mmd.staff_licenses (employee_id, kind, expires_on)
select employee_id, 'cpr', max(expires_on) from proj_mmd.trainings
where name ~* '\mcpr\M' and expires_on is not null and employee_id is not null
group by employee_id
on conflict do nothing;

-- What needs attention: missing, run out, or running out within 60 days. Same
-- rules as licenseDue() in src/lib/crm/licenses.ts; tests/licenses-db.test.mjs
-- checks that the two agree.
create or replace function proj_mmd.license_due(p_today date)
returns table (employee_id uuid, kind text, expires_on date, mark integer)
language sql stable set search_path = '' as $$
  with staff as (
    select id, employment, start_date, coalesce(drives, false) as drives from proj_mmd.employees
    where employment in ('onboarding', 'active') and coalesce(ended_on > p_today, true)
  ), need as (
    -- CPR and First Aid is due before anyone works alone, so a new hire who has
    -- not started yet is not chased for it here.
    select id, 'cpr' as kind from staff where employment = 'active' or start_date <= p_today
    union all
    select s.id, k from staff s, unnest(array['drivers_license', 'auto_insurance', 'registration']) k where s.drives
  ), held as (
    select l.employee_id, l.kind, l.expires_on from proj_mmd.staff_licenses l join staff s on s.id = l.employee_id
    where s.drives or l.kind not in ('drivers_license', 'auto_insurance', 'registration')
  )
  select coalesce(n.id, h.employee_id), coalesce(n.kind, h.kind), h.expires_on,
         case when h.expires_on is null then null
              when h.expires_on < p_today then 0
              when h.expires_on <= p_today + 7 then 7
              when h.expires_on <= p_today + 30 then 30
              else 60 end
  from need n full join held h on h.employee_id = n.id and h.kind = n.kind
  where h.expires_on is null or h.expires_on <= p_today + 60
$$;
revoke all on function proj_mmd.license_due(date) from public, anon;
grant execute on function proj_mmd.license_due(date) to authenticated;

-- One alert with a count when something passes 60, 30 or 7 days, or runs out.
-- Each mark is told once. A new expiry date starts it again.
create or replace function proj_mmd.run_license_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare n_new integer;
begin
  with passed as (
    update proj_mmd.staff_licenses l set reminded = d.mark
    from proj_mmd.license_due((now() at time zone 'America/New_York')::date) d
    where d.employee_id = l.employee_id and d.kind = l.kind and d.mark is not null
      and (l.reminded is null or d.mark < l.reminded)
    returning 1
  ) select count(*) into n_new from passed;
  if n_new > 0 then perform proj_mmd.raise_alert('license', null, n_new, true); end if;
  return n_new;
end $$;
revoke all on function proj_mmd.run_license_check() from public, anon, authenticated;

-- 12:10 UTC is 7:10 AM in New Jersey, 8:10 AM in summer, after the CDS check.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_license_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_license_check';
  perform cron.schedule('mmd_license_check', '10 12 * * *', $c$ select proj_mmd.run_license_check() $c$);
end $$;
notify pgrst, 'reload schema';
