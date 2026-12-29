-- Undo 20261230020000_access_and_log.sql. Promote the earlier deployment first.
-- Anyone with an area switched off can open it again after this.
-- raise_alert keeps the newer version, which behaves the same with nothing switched off.

begin;
update proj_mmd.team_roles set areas_off = '{}' where areas_off <> '{}';
do $$
declare t text;
begin
  foreach t in array array['inquiries', 'bookings', 'contacts', 'applicants', 'applications', 'employees', 'cds_access', 'staff_licenses', 'trainings', 'assignments', 'contact_log'] loop
    if to_regclass('proj_mmd.' || t) is not null then execute format('drop policy if exists area_off on proj_mmd.%I', t); end if;
  end loop;
  foreach t in array array['employees', 'cds_access', 'staff_licenses', 'trainings', 'applications', 'inquiries', 'bookings', 'team_roles'] loop
    execute format('drop trigger if exists log_change on proj_mmd.%I', t);
  end loop;
end $$;
drop function if exists proj_mmd.trg_log_change();
drop function if exists proj_mmd.my_areas_off();
commit;
notify pgrst, 'reload schema';
