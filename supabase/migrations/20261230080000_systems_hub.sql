-- Every outside system the agency works in, in one place: where to sign in, what
-- it is for, what staff do there, how it connects to the others, and notes that
-- build up over time. Links and notes only. Never passwords or client details.
--
-- The list is the agency's own data. MMD's is in 20261230080100_systems_mmd_list.sql,
-- and another agency would run this file with a list of its own.
--
-- Needs 20261230020000_access_and_log.sql. Apply this BEFORE deploying the page.

create table if not exists proj_mmd.systems (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  url         text not null check (url ~ '^https://' and char_length(url) <= 1000),
  purpose     text not null check (char_length(purpose) between 1 and 200),
  does        text check (char_length(does) <= 2000),
  tips        text check (char_length(tips) <= 2000),
  logo        text check (logo ~ '^(/images/systems/[a-z0-9-]+\.(webp|png)|data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+)$' and char_length(logo) <= 60000),
  picture     text check (picture ~ '^(/images/systems/[a-z0-9-]+\.(webp|png)|data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+)$' and char_length(picture) <= 160000),
  color       text not null default '#1e3a8a' check (color ~ '^#[0-9a-f]{6}$'),
  links       jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 12),
  position    integer not null default 0,
  to_check    boolean not null default false,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
comment on column proj_mmd.systems.links is 'What it passes on: [{"to": system id, "way": "out" or "in", "what": text}]';
comment on column proj_mmd.systems.to_check is 'The wording was worked out for the agency and nobody there has confirmed it yet';

create table if not exists proj_mmd.system_notes (
  id          uuid primary key default gen_random_uuid(),
  system_id   uuid not null references proj_mmd.systems(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 1000 and body !~ '\m\d{3}-\d{2}-\d{4}\M'),
  author      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists system_notes_system on proj_mmd.system_notes (system_id, created_at desc);

create or replace function proj_mmd.trg_system_saved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
revoke all on function proj_mmd.trg_system_saved() from public, anon, authenticated;
drop trigger if exists system_saved on proj_mmd.systems;
create trigger system_saved before insert or update on proj_mmd.systems
  for each row execute function proj_mmd.trg_system_saved();
drop trigger if exists log_change on proj_mmd.systems;
create trigger log_change after insert or update on proj_mmd.systems
  for each row execute function proj_mmd.trg_log_change('system');
drop trigger if exists log_change on proj_mmd.system_notes;
create trigger log_change after insert or update on proj_mmd.system_notes
  for each row execute function proj_mmd.trg_log_change('system_note');

alter table proj_mmd.systems enable row level security;
alter table proj_mmd.system_notes enable row level security;
revoke all on proj_mmd.systems, proj_mmd.system_notes from public, anon, authenticated;
grant select, insert, update on proj_mmd.systems to authenticated;
-- A note says what someone wrote on the day. It can be put away, not reworded.
grant select, insert on proj_mmd.system_notes to authenticated;
grant update (archived_at) on proj_mmd.system_notes to authenticated;

drop policy if exists systems_read on proj_mmd.systems;
create policy systems_read on proj_mmd.systems for select to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership', 'viewer']));
drop policy if exists systems_add on proj_mmd.systems;
create policy systems_add on proj_mmd.systems for insert to authenticated with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists systems_edit on proj_mmd.systems;
create policy systems_edit on proj_mmd.systems for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists system_notes_read on proj_mmd.system_notes;
create policy system_notes_read on proj_mmd.system_notes for select to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership', 'viewer']));
drop policy if exists system_notes_add on proj_mmd.system_notes;
create policy system_notes_add on proj_mmd.system_notes for insert to authenticated
  with check (author = (select auth.uid()) and proj_mmd.has_role('mmd', array['admin', 'ops']));
drop policy if exists system_notes_put_away on proj_mmd.system_notes;
create policy system_notes_put_away on proj_mmd.system_notes for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

notify pgrst, 'reload schema';
