-- Undo 20261229220000_staff_licenses.sql. Promote the earlier deployment first.
-- The dates stay in the table, closed to everyone, so nothing has to be typed again.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_license_check';
  end if;
end $$;
drop function if exists proj_mmd.run_license_check();
drop function if exists proj_mmd.license_due(date);
revoke all on proj_mmd.staff_licenses from authenticated;
commit;
notify pgrst, 'reload schema';
