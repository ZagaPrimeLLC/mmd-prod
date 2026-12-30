-- Undo 20261230050000_alert_emails.sql. Promote the earlier deployment first.
-- The bell keeps working. Who had a tick is forgotten.

begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_alert_emails';
  end if;
end $$;
drop trigger if exists queue_alert_email on proj_mmd.team_alerts;
drop function if exists proj_mmd.trg_queue_alert_email();
drop function if exists proj_mmd.run_alert_emails();
drop function if exists proj_mmd.test_alert_email();
drop function if exists proj_mmd.stop_alert_emails();
drop function if exists proj_mmd.make_alert_email_key();
drop function if exists proj_mmd.note_alert_emails(text, uuid[], text, boolean);
drop function if exists proj_mmd.take_alert_emails(text);
drop function if exists proj_mmd.check_alert_email_key(text);
drop function if exists proj_mmd.wake_alert_emails();
drop function if exists proj_mmd.alert_email_group(text);
drop table if exists proj_mmd.alert_emails;
drop table if exists proj_mmd.alert_email_setup;
alter table proj_mmd.team_roles drop column if exists email_alerts;
commit;
notify pgrst, 'reload schema';
