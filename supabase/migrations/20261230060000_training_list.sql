-- MMD's own list of trainings, sorted into categories, and removing a training
-- record. The state's courses are not on this list: their groups and deadlines
-- are fixed in src/lib/crm/courses.ts.
--
-- Needs 20261230050000_alert_emails.sql. Apply this BEFORE deploying the pages.

create table if not exists proj_mmd.training_types (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 160),
  category      text not null default 'Everything else' check (char_length(category) between 1 and 60),
  renews_months integer check (renews_months between 1 and 120),
  archived_at   timestamptz,      -- off the list. The records people have stay.
  created_at    timestamptz not null default now()
);
create unique index if not exists training_types_name on proj_mmd.training_types (lower(name));

alter table proj_mmd.training_types enable row level security;
revoke all on proj_mmd.training_types from public, anon, authenticated;
grant select, insert, update on proj_mmd.training_types to authenticated;
drop policy if exists training_types_read on proj_mmd.training_types;
create policy training_types_read on proj_mmd.training_types for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership', 'viewer']));
drop policy if exists training_types_add on proj_mmd.training_types;
create policy training_types_add on proj_mmd.training_types for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists training_types_edit on proj_mmd.training_types;
create policy training_types_edit on proj_mmd.training_types for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists area_off on proj_mmd.training_types;
create policy area_off on proj_mmd.training_types as restrictive for all to authenticated
  using (not 'staff' = any((select proj_mmd.my_areas_off())::text[]));

alter table proj_mmd.trainings add column if not exists type_id uuid references proj_mmd.training_types(id) on delete set null;
create index if not exists trainings_type on proj_mmd.trainings (type_id);

-- What is already recorded and is not a state course goes on the list, unsorted.
insert into proj_mmd.training_types (name)
select min(trim(name)) from proj_mmd.trainings where course is null and char_length(trim(name)) between 1 and 160 group by lower(trim(name))
on conflict do nothing;
update proj_mmd.trainings t set type_id = y.id from proj_mmd.training_types y
where t.type_id is null and t.course is null and lower(trim(t.name)) = lower(y.name);

-- A record put in by mistake can come out. The change log keeps who took it out.
grant delete on proj_mmd.trainings to authenticated;
drop policy if exists trainings_office_remove on proj_mmd.trainings;
create policy trainings_office_remove on proj_mmd.trainings for delete to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']));

drop trigger if exists log_change on proj_mmd.training_types;
create trigger log_change after insert or update on proj_mmd.training_types
  for each row execute function proj_mmd.trg_log_change('training_type');

notify pgrst, 'reload schema';
