-- Undo 20261230080200_systems_add_adp.sql. Takes ADP out only if nobody at MMD has
-- changed it or written a note on it.

delete from proj_mmd.systems s
 where s.id = '5e000000-0000-4000-8000-000000000004'
   and s.updated_by is null
   and not exists (select 1 from proj_mmd.system_notes n where n.system_id = s.id);
