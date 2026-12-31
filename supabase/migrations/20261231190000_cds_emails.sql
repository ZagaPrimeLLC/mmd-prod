-- Sends CDS requests from the CDS access page, and keeps a record of each one.
--
-- A request to CDS has to carry each person's UserID and verification code, and
-- both hold the last four digits of a Social Security number. They are typed in
-- when the email is sent, go into that email, and are never saved. There is no
-- column for them here or for the text of the email, and there must not be one.
--
-- Needs 20261230020000_access_and_log.sql. Apply this BEFORE deploying the page.

create table if not exists proj_mmd.cds_setup (
  only_row   boolean primary key default true check (only_row),
  send_to    text not null default 'cdsta@rwjms.rutgers.edu'
             check (char_length(send_to) <= 254 and send_to ~* '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into proj_mmd.cds_setup default values on conflict do nothing;

create table if not exists proj_mmd.cds_emails (
  -- Made by the page before it sends, so pressing twice cannot send twice.
  id           uuid primary key,
  kind         text not null check (kind in ('request', 'removal')),
  employee_ids uuid[] not null check (cardinality(employee_ids) between 1 and 25),
  -- Filled in here from the staff list, never from the page.
  names        text[] not null default '{}',
  sent_to      text not null check (char_length(sent_to) <= 254 and sent_to ~* '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$'),
  sent_from    text not null check (char_length(sent_from) <= 254),
  signed_by    text not null check (char_length(signed_by) between 1 and 120),
  -- unsure: the connection dropped after the email was handed over, so it may have gone.
  status       text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'unsure')),
  error        text check (char_length(error) <= 200),
  sent_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists cds_emails_newest on proj_mmd.cds_emails (created_at desc);

create or replace function proj_mmd.trg_cds_setup() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists cds_setup_touch on proj_mmd.cds_setup;
create trigger cds_setup_touch before update on proj_mmd.cds_setup
  for each row execute function proj_mmd.trg_cds_setup();

create or replace function proj_mmd.trg_cds_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.names := array(
      select e.full_name from unnest(new.employee_ids) with ordinality as x(id, n)
      join proj_mmd.employees e on e.id = x.id order by x.n);
    if cardinality(new.names) <> cardinality(new.employee_ids)
       or (select count(distinct i) from unnest(new.employee_ids) i) <> cardinality(new.employee_ids) then
      raise exception 'Someone on this request is not on the staff list any more.';
    end if;
  else
    new.finished_at := now();
  end if;
  return new;
end $$;
drop trigger if exists cds_email_fill on proj_mmd.cds_emails;
create trigger cds_email_fill before insert or update on proj_mmd.cds_emails
  for each row execute function proj_mmd.trg_cds_email();

alter table proj_mmd.cds_setup enable row level security;
alter table proj_mmd.cds_emails enable row level security;
revoke all on proj_mmd.cds_setup, proj_mmd.cds_emails from public, anon, authenticated;
grant select, update (send_to) on proj_mmd.cds_setup to authenticated;
grant select, insert (id, kind, employee_ids, sent_to, sent_from, signed_by), update (status, error) on proj_mmd.cds_emails to authenticated;

do $$
declare t text;
begin
  foreach t in array array['cds_setup', 'cds_emails'] loop
    execute format('drop policy if exists team_read on proj_mmd.%I', t);
    execute format('create policy team_read on proj_mmd.%I for select to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'', ''leadership'']))', t);
    execute format('drop policy if exists area_off on proj_mmd.%I', t);
    execute format('create policy area_off on proj_mmd.%I as restrictive for all to authenticated using (not ''staff'' = any((select proj_mmd.my_areas_off())::text[]))', t);
  end loop;
end $$;
drop policy if exists office_edit on proj_mmd.cds_setup;
create policy office_edit on proj_mmd.cds_setup for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists office_send on proj_mmd.cds_emails;
create policy office_send on proj_mmd.cds_emails for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']) and sent_by = (select auth.uid()) and status = 'sending');
-- The outcome is written once, by whoever sent it. After that the record is fixed.
drop policy if exists office_finish on proj_mmd.cds_emails;
create policy office_finish on proj_mmd.cds_emails for update to authenticated
  using (sent_by = (select auth.uid()) and status = 'sending' and proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (sent_by = (select auth.uid()) and status <> 'sending');

notify pgrst, 'reload schema';
