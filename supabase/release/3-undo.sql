-- Undo, last step first. Promote the earlier version in Vercel BEFORE running this. One transaction: all or nothing.
-- The website visit counts already saved stay in site_visits and site_events.
begin;

-- ===== 20261230080100_systems_mmd_list =====
-- Undo 20261230080100_systems_mmd_list.sql. Takes out only the rows nobody at MMD
-- has changed or written a note on.

delete from proj_mmd.systems s
 where s.id in ('5e000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000003')
   and s.updated_by is null
   and not exists (select 1 from proj_mmd.system_notes n where n.system_id = s.id);

-- ===== 20261230080000_systems_hub =====
-- Undo 20261230080000_systems_hub.sql. Promote the earlier deployment first.
-- The systems and their notes stay, closed to everyone.
revoke all on proj_mmd.systems, proj_mmd.system_notes from authenticated;
revoke update (archived_at) on proj_mmd.system_notes from authenticated;
drop trigger if exists log_change on proj_mmd.systems;
drop trigger if exists log_change on proj_mmd.system_notes;

-- ===== 20261230060000_training_list =====
-- Undo 20261230060000_training_list.sql. Promote the earlier deployment first.
-- The list and its categories stay, closed to everyone. Records can no longer be removed.
drop policy if exists trainings_office_remove on proj_mmd.trainings;
revoke delete on proj_mmd.trainings from authenticated;
drop trigger if exists log_change on proj_mmd.training_types;
drop policy if exists area_off on proj_mmd.training_types;
revoke all on proj_mmd.training_types from authenticated;

-- ===== 20261230050000_alert_emails =====
-- Undo 20261230050000_alert_emails.sql. Promote the earlier deployment first.
-- The bell keeps working. Who had a tick is forgotten.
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

-- ===== 20261230040000_documents_and_reports =====
-- Undo 20261230040000_documents_and_reports.sql. Promote the earlier deployment first.
-- The documents, files and reports stay, closed to everyone.
revoke all on proj_mmd.library_documents, proj_mmd.document_versions, proj_mmd.daily_reports from authenticated;
drop policy if exists mmd_documents_read on storage.objects;
drop policy if exists mmd_documents_add on storage.objects;

-- ===== 20261230030000_exclusion_checks =====
-- Undo 20261230030000_exclusion_checks.sql. Promote the earlier deployment first.
-- The checks stay, closed to everyone, because they are a record.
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

-- ===== 20261230020000_access_and_log =====
-- Undo 20261230020000_access_and_log.sql. Promote the earlier deployment first.
-- Anyone with an area switched off can open it again after this.
-- raise_alert keeps the newer version, which behaves the same with nothing switched off.
update proj_mmd.team_roles set areas_off = '{}' where areas_off <> '{}';
do $$
declare r record;
begin
  -- Found by name, so tables that later steps put these on are covered too.
  for r in select tablename as tab from pg_policies where schemaname = 'proj_mmd' and policyname = 'area_off' loop
    execute format('drop policy area_off on proj_mmd.%I', r.tab);
  end loop;
  for r in select c.relname as tab from pg_trigger g join pg_class c on c.oid = g.tgrelid
           where g.tgname = 'log_change' and c.relnamespace = 'proj_mmd'::regnamespace loop
    execute format('drop trigger log_change on proj_mmd.%I', r.tab);
  end loop;
end $$;
drop function if exists proj_mmd.trg_log_change();
drop function if exists proj_mmd.my_areas_off();

-- ===== 20261230010000_sources_and_hires =====
-- Undo 20261230010000_sources_and_hires.sql. Promote the earlier deployment first.
-- The columns stay, so what was recorded is not lost.
drop trigger if exists application_hired on proj_mmd.employees;
drop trigger if exists link_application on proj_mmd.employees;
drop trigger if exists closed_from on proj_mmd.applications;
drop trigger if exists closed_from on proj_mmd.inquiries;
drop function if exists proj_mmd.trg_application_hired();
drop function if exists proj_mmd.trg_link_application();
drop function if exists proj_mmd.trg_closed_from();
drop function if exists proj_mmd._application_for(text);

-- ===== 20261230000000_follow_ups =====
-- Undo 20261230000000_follow_ups.sql. Promote the earlier deployment first.
-- The log and the dates stay, closed to everyone, and applicants are view only again.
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

-- ===== 20261229230000_state_courses =====
-- Undo 20261229230000_state_courses.sql. Promote the earlier deployment first.
-- Finished courses stay on the training list, and the added columns stay unused.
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

-- ===== 20261229220000_staff_licenses =====
-- Undo 20261229220000_staff_licenses.sql. Promote the earlier deployment first.
-- The dates stay in the table, closed to everyone, so nothing has to be typed again.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_license_check';
  end if;
end $$;
drop function if exists proj_mmd.run_license_check();
drop function if exists proj_mmd.license_due(date);
revoke all on proj_mmd.staff_licenses from authenticated;

-- ===== 20261229210000_request_alerts =====
-- Undo 20261229210000_request_alerts.sql. Promote the earlier deployment first.
-- The answered_at dates stay, so no reply time is lost.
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

-- ===== 20261229190000_website_analytics =====
-- Undo 20261229190000_website_analytics.sql. Promote the earlier deployment first.
-- Stops new counts and closes the reports. The counts already saved stay; drop
-- proj_mmd.site_events and proj_mmd.site_visits by hand if they are not wanted.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_site_visits_purge';
  end if;
end $$;

drop function if exists proj_mmd.site_report(date, date);
drop function if exists proj_mmd.site_live();
drop function if exists proj_mmd.site_totals(timestamptz, timestamptz);
drop function if exists proj_mmd.record_site_events(jsonb, jsonb);
drop function if exists proj_mmd.purge_site_visits();
drop function if exists proj_mmd.site_public_path(text);
commit;
notify pgrst, 'reload schema';
