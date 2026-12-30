-- Undo 20261230060000_training_list.sql. Promote the earlier deployment first.
-- The list and its categories stay, closed to everyone. Records can no longer be removed.

begin;
drop policy if exists trainings_office_remove on proj_mmd.trainings;
revoke delete on proj_mmd.trainings from authenticated;
drop trigger if exists log_change on proj_mmd.training_types;
drop policy if exists area_off on proj_mmd.training_types;
revoke all on proj_mmd.training_types from authenticated;
commit;
notify pgrst, 'reload schema';
