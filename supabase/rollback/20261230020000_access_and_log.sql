-- Undo 20261230020000_access_and_log.sql. Promote the earlier deployment first.
-- Anyone with an area switched off can open it again after this.
-- raise_alert keeps the newer version, which behaves the same with nothing switched off.

begin;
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
commit;
notify pgrst, 'reload schema';
