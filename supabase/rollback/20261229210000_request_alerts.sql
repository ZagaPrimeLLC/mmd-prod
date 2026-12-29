-- Undo 20261229210000_request_alerts.sql. Promote the earlier deployment first.
-- The answered_at dates stay, so no reply time is lost.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_request_check';
  end if;
end $$;
drop trigger if exists alert_new_inquiry on proj_mmd.inquiries;
drop trigger if exists alert_new_booking on proj_mmd.bookings;
drop trigger if exists alert_new_application on proj_mmd.applications;
drop trigger if exists answered on proj_mmd.inquiries;
drop trigger if exists answered on proj_mmd.bookings;
drop function if exists proj_mmd.run_request_check();
drop function if exists proj_mmd.reply_due(timestamptz);
drop function if exists proj_mmd.trg_answered();
drop function if exists proj_mmd.trg_alert_new();
drop function if exists proj_mmd.raise_alert(text, uuid, integer, boolean);
drop table if exists proj_mmd.team_alerts;
commit;
notify pgrst, 'reload schema';
