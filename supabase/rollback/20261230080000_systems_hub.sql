-- Undo 20261230080000_systems_hub.sql. Promote the earlier deployment first.
-- The systems and their notes stay, closed to everyone.

begin;
revoke all on proj_mmd.systems, proj_mmd.system_notes from authenticated;
revoke update (archived_at) on proj_mmd.system_notes from authenticated;
drop trigger if exists log_change on proj_mmd.systems;
drop trigger if exists log_change on proj_mmd.system_notes;
commit;
notify pgrst, 'reload schema';
