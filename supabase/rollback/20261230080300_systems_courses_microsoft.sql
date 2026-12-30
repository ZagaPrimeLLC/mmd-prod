-- Undo 20261230080300_systems_courses_microsoft.sql. Takes each one out only if nobody at
-- MMD has changed it or written a note on it. ADP keeps its new color, which every version accepts.

delete from proj_mmd.systems s
 where s.id in ('5e000000-0000-4000-8000-000000000005', '5e000000-0000-4000-8000-000000000006')
   and s.updated_by is null
   and not exists (select 1 from proj_mmd.system_notes n where n.system_id = s.id);
