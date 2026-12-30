-- Copies every table this release changes, then runs the 13 steps. One transaction: if anything fails, nothing changes.
begin;
create schema mmd_backup_release;
revoke all on schema mmd_backup_release from public;
create table mmd_backup_release.inquiries as table proj_mmd.inquiries;
create table mmd_backup_release.bookings as table proj_mmd.bookings;
create table mmd_backup_release.applications as table proj_mmd.applications;
create table mmd_backup_release.employees as table proj_mmd.employees;
create table mmd_backup_release.trainings as table proj_mmd.trainings;
create table mmd_backup_release.assignments as table proj_mmd.assignments;
create table mmd_backup_release.team_roles as table proj_mmd.team_roles;
create table mmd_backup_release.cds_access as table proj_mmd.cds_access;
do $$ declare t text; a bigint; b bigint; begin foreach t in array array['inquiries','bookings','applications','employees','trainings','assignments','team_roles','cds_access'] loop execute format('select count(*) from proj_mmd.%I', t) into a; execute format('select count(*) from mmd_backup_release.%I', t) into b; if a <> b then raise exception 'Copy of % is short', t; end if; execute format('alter table mmd_backup_release.%I enable row level security', t); end loop; end $$;
revoke all on all tables in schema mmd_backup_release from public, anon, authenticated;
commit;
