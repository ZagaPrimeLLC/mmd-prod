-- Undo 20261229230000_state_courses.sql. Promote the earlier deployment first.
-- Finished courses stay on the training list, and the added columns stay unused.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_course_check';
  end if;
end $$;
drop function if exists proj_mmd.run_course_check();
drop function if exists proj_mmd.course_due(date);
drop table if exists proj_mmd.course_reminders;
-- The earlier bell does not know these kinds.
delete from proj_mmd.team_alerts where kind in ('course', 'pack');
commit;
notify pgrst, 'reload schema';
