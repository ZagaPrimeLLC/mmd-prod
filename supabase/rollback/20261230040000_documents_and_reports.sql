-- Undo 20261230040000_documents_and_reports.sql. Promote the earlier deployment first.
-- The documents, files and reports stay, closed to everyone.

begin;
revoke all on proj_mmd.library_documents, proj_mmd.document_versions, proj_mmd.daily_reports from authenticated;
drop policy if exists mmd_documents_read on storage.objects;
drop policy if exists mmd_documents_add on storage.objects;
commit;
notify pgrst, 'reload schema';
