-- Undo 20261230080100_systems_mmd_list.sql. Takes out only the rows nobody at MMD
-- has changed or written a note on.

delete from proj_mmd.systems s
 where s.id in ('5e000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000003')
   and s.updated_by is null
   and not exists (select 1 from proj_mmd.system_notes n where n.system_id = s.id);
