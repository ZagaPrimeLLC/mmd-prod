-- Undo 20261230030000_exclusion_checks.sql. Promote the earlier deployment first.
-- The checks stay, closed to everyone, because they are a record.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_exclusion_check';
  end if;
end $$;
drop function if exists proj_mmd.run_exclusion_check();
drop function if exists proj_mmd.exclusion_left(date);
revoke all on proj_mmd.exclusion_checks, proj_mmd.exclusion_others from authenticated;
delete from proj_mmd.team_alerts where kind = 'exclusion';
commit;
notify pgrst, 'reload schema';
