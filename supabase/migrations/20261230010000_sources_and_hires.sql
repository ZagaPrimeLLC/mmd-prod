-- Two things the Sources page needs: how far someone got before they were
-- closed, and which application a member of staff came from.
--
-- Needs 20261230000000_follow_ups.sql. Apply this BEFORE deploying the page.

alter table proj_mmd.applications add column if not exists closed_from text;
alter table proj_mmd.inquiries    add column if not exists closed_from text;
alter table proj_mmd.employees    add column if not exists application_id uuid references proj_mmd.applications(id) on delete set null;
create unique index if not exists employees_application on proj_mmd.employees (application_id) where application_id is not null;

create or replace function proj_mmd.trg_closed_from() returns trigger
language plpgsql set search_path = '' as $$
declare
  k     text := tg_argv[0];
  v_was text := to_jsonb(old) ->> k;
  v_now text := to_jsonb(new) ->> k;
begin
  -- Opening someone again clears it, so a slip of the hand is not counted.
  new.closed_from := case when v_now = tg_argv[1] then v_was end;
  return new;
end $$;
drop trigger if exists closed_from on proj_mmd.applications;
create trigger closed_from before update of stage on proj_mmd.applications
  for each row when (old.stage is distinct from new.stage) execute function proj_mmd.trg_closed_from('stage', 'archived');
drop trigger if exists closed_from on proj_mmd.inquiries;
create trigger closed_from before update of status on proj_mmd.inquiries
  for each row when (old.status is distinct from new.status) execute function proj_mmd.trg_closed_from('status', 'closed');

-- The newest application under the same email that nobody is linked to yet.
create or replace function proj_mmd._application_for(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id
    from proj_mmd.applications a
    join proj_mmd.applicants p on p.id = a.applicant_id
   where nullif(trim(p_email), '') is not null
     and lower(trim(p.email)) = lower(trim(p_email))
     and not exists (select 1 from proj_mmd.employees e where e.application_id = a.id)
   order by a.created_at desc
   limit 1;
$$;
revoke all on function proj_mmd._application_for(text) from public, anon, authenticated;

-- Added from the staff form, an onboarding pack or an import: the link is made either way.
create or replace function proj_mmd.trg_link_application() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.application_id is null then
    new.application_id := proj_mmd._application_for(new.email);
  end if;
  return new;
end $$;
create or replace function proj_mmd.trg_application_hired() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update proj_mmd.applications set stage = 'completed', follow_up_on = null
   where id = new.application_id and stage <> 'completed';
  return null;
end $$;
revoke all on function proj_mmd.trg_link_application(), proj_mmd.trg_application_hired(), proj_mmd.trg_closed_from() from public, anon, authenticated;
drop trigger if exists link_application on proj_mmd.employees;
create trigger link_application before insert on proj_mmd.employees
  for each row execute function proj_mmd.trg_link_application();
drop trigger if exists application_hired on proj_mmd.employees;
create trigger application_hired after insert or update of application_id on proj_mmd.employees
  for each row when (new.application_id is not null) execute function proj_mmd.trg_application_hired();

-- People already on the staff list, one at a time so no application is used twice.
do $$
declare r record;
begin
  for r in select id, email from proj_mmd.employees where application_id is null and email is not null loop
    update proj_mmd.employees set application_id = proj_mmd._application_for(r.email) where id = r.id;
  end loop;
end $$;

notify pgrst, 'reload schema';
