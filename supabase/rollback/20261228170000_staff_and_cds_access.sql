-- Undo 20261228170000_staff_and_cds_access.sql. Promote the earlier deployment first.
-- Stops the daily check and takes its card and permissions away. The new columns
-- and the cds_access table stay, so no staff or CDS record is lost. The earlier
-- pages do not read them.

begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_cds_check';
  end if;
end $$;

delete from proj_mmd.tasks where source_key = 'cds_check';

drop function if exists proj_mmd.run_cds_check();
drop function if exists proj_mmd.cds_card_owner();
drop function if exists proj_mmd.cds_due(date);
drop function if exists proj_mmd.cds_status(proj_mmd.employees, proj_mmd.cds_access, date);
drop function if exists proj_mmd.add_business_days(date, integer);
drop function if exists proj_mmd.remove_example_staff();

drop policy if exists employees_office_edit on proj_mmd.employees;
drop policy if exists employees_office_add on proj_mmd.employees;
drop policy if exists trainings_office_add on proj_mmd.trainings;
drop policy if exists trainings_office_edit on proj_mmd.trainings;

revoke all on proj_mmd.cds_access from authenticated;

commit;
notify pgrst, 'reload schema';
