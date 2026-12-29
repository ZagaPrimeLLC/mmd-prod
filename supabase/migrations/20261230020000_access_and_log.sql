-- Two things: an administrator can switch off an area for one person, and
-- every change to a record is logged with who made it.
--
-- The rules here are RESTRICTIVE, so they only ever take away. Someone who
-- could not see a table before still cannot.
--
-- Needs 20261230010000_sources_and_hires.sql. Apply this BEFORE deploying the pages.

alter table proj_mmd.team_roles add column if not exists areas_off text[] not null default '{}';
alter table proj_mmd.team_roles drop constraint if exists team_roles_areas_off;
alter table proj_mmd.team_roles add constraint team_roles_areas_off check (areas_off <@ array['requests', 'applicants', 'staff']);

-- An administrator is never shut out, whatever the list says.
create or replace function proj_mmd.my_areas_off() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select areas_off from proj_mmd.team_roles where user_id = auth.uid() and role <> 'admin'), '{}');
$$;
revoke all on function proj_mmd.my_areas_off() from public, anon;
grant execute on function proj_mmd.my_areas_off() to authenticated;

do $$
declare r record; v_kind "char";
begin
  for r in select * from (values
    ('inquiries', 'requests'), ('bookings', 'requests'), ('contacts', 'requests'),
    ('applicants', 'applicants'), ('applications', 'applicants'),
    ('employees', 'staff'), ('cds_access', 'staff'), ('staff_licenses', 'staff'), ('trainings', 'staff'), ('assignments', 'staff')
  ) v(tab, area) loop
    select relkind into v_kind from pg_class where oid = to_regclass('proj_mmd.' || r.tab);
    if v_kind is null then
      raise notice 'proj_mmd.% is not here, skipped', r.tab;
    elsif v_kind <> 'r' then
      raise exception 'proj_mmd.% is a view, so a policy cannot protect it. Stop and look before going on.', r.tab;
    else
      execute format('drop policy if exists area_off on proj_mmd.%I', r.tab);
      execute format('create policy area_off on proj_mmd.%I as restrictive for all to authenticated
        using (not %L = any((select proj_mmd.my_areas_off())::text[]))', r.tab, r.area);
    end if;
  end loop;
end $$;
drop policy if exists area_off on proj_mmd.contact_log;
create policy area_off on proj_mmd.contact_log as restrictive for all to authenticated
  using (not (case when application_id is null then 'requests' else 'applicants' end) = any((select proj_mmd.my_areas_off())::text[]));

-- The bell follows the same switches. The morning follow up count covers both lists.
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
  v_areas text[] := case when p_kind = 'application' then array['applicants'] when p_kind in ('license', 'course', 'pack') then array['staff']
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

-- ── Who changed what ──
-- The names of the fields only. The old and new values are not kept, so the
-- log can never hold something that should not be in it.
create or replace function proj_mmd.trg_log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new    jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old    jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row    jsonb := coalesce(v_new, v_old);
  v_fields text[];
begin
  -- Website forms and the daily checks have nobody signed in, and are not changes by staff.
  if auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_fields
      from jsonb_object_keys(v_new) k
     where v_new -> k is distinct from v_old -> k
       and k not in ('updated_at', 'last_contact_at', 'contact_attempts', 'closed_from', 'answered_at', 'handled_at', 'reminded', 'checked_by', 'updated_by');
    if v_fields is null then return null; end if;
  end if;
  insert into proj_mmd.activity_log (actor_id, verb, entity_type, entity_id, meta)
  values (auth.uid(), case tg_op when 'INSERT' then 'added' when 'UPDATE' then 'changed' else 'deleted' end, tg_argv[0],
          coalesce(v_row ->> 'employee_id', v_row ->> 'user_id', v_row ->> 'id')::uuid,
          case when v_fields is null then '{}'::jsonb else jsonb_build_object('fields', to_jsonb(v_fields)) end);
  return null;
end $$;
revoke all on function proj_mmd.trg_log_change() from public, anon, authenticated;

do $$
declare r record;
begin
  -- New applicants and new team members are already logged by the functions that add them.
  for r in select * from (values
    ('employees', 'employee', 'insert or update or delete'), ('cds_access', 'cds_access', 'insert or update or delete'),
    ('staff_licenses', 'staff_license', 'insert or update or delete'), ('trainings', 'training', 'insert or update or delete'),
    ('applications', 'application', 'update or delete'), ('inquiries', 'inquiry', 'update or delete'), ('bookings', 'booking', 'update or delete'),
    ('team_roles', 'team_role', 'update')
  ) v(tab, thing, ops) loop
    execute format('drop trigger if exists log_change on proj_mmd.%I', r.tab);
    execute format('create trigger log_change after %s on proj_mmd.%I for each row execute function proj_mmd.trg_log_change(%L)', r.ops, r.tab, r.thing);
  end loop;
end $$;
create index if not exists activity_log_actor on proj_mmd.activity_log (actor_id, created_at desc);

notify pgrst, 'reload schema';
