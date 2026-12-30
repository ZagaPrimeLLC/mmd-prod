-- Undo 20261229190000_website_analytics.sql. Promote the earlier deployment first.
-- Stops new counts and closes the reports. The counts already saved stay; drop
-- proj_mmd.site_events and proj_mmd.site_visits by hand if they are not wanted.

begin;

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
