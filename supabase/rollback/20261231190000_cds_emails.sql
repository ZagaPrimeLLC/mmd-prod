-- Undo cds_emails. Promote the earlier deployment in Vercel first.
-- The record of what was sent is kept, closed to everyone.
do $$
begin
  if exists (select 1 from proj_mmd.cds_emails) then
    revoke all on proj_mmd.cds_emails from authenticated;
  else
    drop table proj_mmd.cds_emails;
    drop function if exists proj_mmd.trg_cds_email();
  end if;
end $$;
drop table if exists proj_mmd.cds_setup;
drop function if exists proj_mmd.trg_cds_setup();
notify pgrst, 'reload schema';
