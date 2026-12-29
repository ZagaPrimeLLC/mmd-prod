-- Undo 20261230000000_follow_ups.sql. Promote the earlier deployment first.
-- The log and the dates stay, closed to everyone, and applicants are view only again.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_follow_up_check';
  end if;
end $$;
drop function if exists proj_mmd.run_follow_up_check();
drop trigger if exists first_follow_up on proj_mmd.inquiries;
drop trigger if exists first_follow_up on proj_mmd.applications;
drop function if exists proj_mmd.trg_first_follow_up();
drop policy if exists applications_office_edit on proj_mmd.applications;
revoke all on proj_mmd.contact_log from authenticated;
delete from proj_mmd.team_alerts where kind = 'follow_up';
commit;
notify pgrst, 'reload schema';
