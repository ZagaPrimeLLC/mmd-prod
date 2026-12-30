-- A document library for MMD's own policies, procedures and forms, with every
-- earlier version kept, and a short daily report from each person in the office.
-- Neither is a place for client or staff files.
--
-- The table is library_documents because proj_mmd.documents already holds the files
-- that onboarding packs send out.
--
-- Needs 20261230030000_exclusion_checks.sql. Apply this BEFORE deploying the pages.

create table if not exists proj_mmd.library_documents (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 160),
  kind        text not null check (kind in ('policy', 'procedure', 'form', 'training', 'state', 'other')),
  body        text check (char_length(body) <= 20000),
  link        text check (link ~ '^https://' and char_length(link) <= 1000),
  file_path   text,
  file_name   text check (char_length(file_name) <= 100),
  review_on   date,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  check (body is not null or link is not null or file_path is not null)
);
create table if not exists proj_mmd.document_versions (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references proj_mmd.library_documents(id) on delete cascade,
  body        text,
  link        text,
  file_path   text,
  file_name   text,
  from_at     timestamptz not null,
  until_at    timestamptz not null default now(),
  saved_by    uuid references auth.users(id) on delete set null
);
create index if not exists document_versions_doc on proj_mmd.document_versions (document_id, until_at desc);

create or replace function proj_mmd.trg_document_saved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.body, old.link, old.file_path) is distinct from (new.body, new.link, new.file_path) then
    insert into proj_mmd.document_versions (document_id, body, link, file_path, file_name, from_at, saved_by)
    values (old.id, old.body, old.link, old.file_path, old.file_name, old.updated_at, old.updated_by);
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
revoke all on function proj_mmd.trg_document_saved() from public, anon, authenticated;
drop trigger if exists document_saved on proj_mmd.library_documents;
create trigger document_saved before insert or update on proj_mmd.library_documents
  for each row execute function proj_mmd.trg_document_saved();
drop trigger if exists log_change on proj_mmd.library_documents;
create trigger log_change after insert or update on proj_mmd.library_documents
  for each row execute function proj_mmd.trg_log_change('document');

create table if not exists proj_mmd.daily_reports (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,
  author     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  done       text not null check (char_length(done) between 1 and 3000),
  stuck      text check (char_length(stuck) <= 2000),
  next       text check (char_length(next) <= 2000),
  updated_at timestamptz not null default now(),
  unique (day, author)
);
create index if not exists daily_reports_day on proj_mmd.daily_reports (day desc);
-- Today or yesterday only, so a report says what was known on the day.
create or replace function proj_mmd.trg_daily_report() returns trigger
language plpgsql set search_path = '' as $$
declare v_today date := (now() at time zone 'America/New_York')::date;
begin
  if new.day not between v_today - 1 and v_today then
    raise exception 'Only today and yesterday can be written.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists daily_report on proj_mmd.daily_reports;
create trigger daily_report before insert or update on proj_mmd.daily_reports
  for each row execute function proj_mmd.trg_daily_report();

alter table proj_mmd.library_documents enable row level security;
alter table proj_mmd.document_versions enable row level security;
alter table proj_mmd.daily_reports enable row level security;
revoke all on proj_mmd.library_documents, proj_mmd.document_versions, proj_mmd.daily_reports from public, anon, authenticated;
grant select, insert, update on proj_mmd.library_documents, proj_mmd.daily_reports to authenticated;
grant select on proj_mmd.document_versions to authenticated;

-- Procedures are for everyone on the team.
drop policy if exists documents_read on proj_mmd.library_documents;
create policy documents_read on proj_mmd.library_documents for select to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership', 'viewer']));
drop policy if exists documents_add on proj_mmd.library_documents;
create policy documents_add on proj_mmd.library_documents for insert to authenticated with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists documents_edit on proj_mmd.library_documents;
create policy documents_edit on proj_mmd.library_documents for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists versions_read on proj_mmd.document_versions;
create policy versions_read on proj_mmd.document_versions for select to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));

drop policy if exists reports_read on proj_mmd.daily_reports;
create policy reports_read on proj_mmd.daily_reports for select to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists reports_add on proj_mmd.daily_reports;
create policy reports_add on proj_mmd.daily_reports for insert to authenticated
  with check (author = (select auth.uid()) and proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists reports_edit on proj_mmd.daily_reports;
create policy reports_edit on proj_mmd.daily_reports for update to authenticated
  using (author = (select auth.uid()) and proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (author = (select auth.uid()));

-- Files: private, opened through a link that lasts a minute. No update or
-- delete, because an earlier version still points at its own file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mmd-documents', 'mmd-documents', false, 20971520, array[
  'application/pdf', 'image/png', 'image/jpeg', 'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do nothing;
drop policy if exists mmd_documents_read on storage.objects;
create policy mmd_documents_read on storage.objects for select to authenticated
  using (bucket_id = 'mmd-documents' and proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership', 'viewer']));
drop policy if exists mmd_documents_add on storage.objects;
create policy mmd_documents_add on storage.objects for insert to authenticated
  with check (bucket_id = 'mmd-documents' and proj_mmd.has_role('mmd', array['admin', 'ops']));

notify pgrst, 'reload schema';
