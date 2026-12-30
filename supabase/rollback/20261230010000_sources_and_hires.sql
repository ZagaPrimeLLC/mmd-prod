-- Undo 20261230010000_sources_and_hires.sql. Promote the earlier deployment first.
-- The columns stay, so what was recorded is not lost.

begin;
drop trigger if exists application_hired on proj_mmd.employees;
drop trigger if exists link_application on proj_mmd.employees;
drop trigger if exists closed_from on proj_mmd.applications;
drop trigger if exists closed_from on proj_mmd.inquiries;
drop function if exists proj_mmd.trg_application_hired();
drop function if exists proj_mmd.trg_link_application();
drop function if exists proj_mmd.trg_closed_from();
drop function if exists proj_mmd._application_for(text);
commit;
notify pgrst, 'reload schema';
