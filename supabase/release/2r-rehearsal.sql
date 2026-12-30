-- The 13 steps. One transaction: if anything fails, nothing changes.
begin;
do $$ begin if to_regnamespace('mmd_backup_release') is null then raise exception 'No saved copy'; end if; end $$;
-- ===== 20261229190000_website_analytics =====
-- Website analytics. Anonymous counts of visits to the public site, for the
-- Website analytics pages in the CRM. Holds no name, internet address or cookie,
-- nothing typed into a form, and no link between a visit and a request or
-- application. src/lib/analytics/events.ts lists what may be counted.
--
-- Safe to run twice. The unreleased redesign has an older design under the names
-- web_*; nothing here touches those.
create table if not exists proj_mmd.site_visits (
  id         text primary key,
  started_at timestamptz not null,
  landing    text not null,
  source     text,          -- campaign source, or the other site's name; empty means direct
  medium     text,
  campaign   text,
  device     text check (device in ('phone', 'tablet', 'computer')),
  country    text,
  region     text,
  city       text
);
create index if not exists site_visits_started_idx on proj_mmd.site_visits (started_at);

create table if not exists proj_mmd.site_events (
  id       text primary key,   -- made by the browser, so a batch sent twice counts once
  visit_id text not null references proj_mmd.site_visits (id) on delete cascade,
  at       timestamptz not null,
  kind     text not null check (kind in ('view', 'click', 'contact', 'form_start', 'scroll', 'time', 'outbound', 'download')),
  path     text not null,
  target   text,
  area     text check (area in ('header', 'page', 'footer', 'chat')),
  n        integer check (n between 1 and 1800)
);
create index if not exists site_events_at_idx on proj_mmd.site_events (at);
create index if not exists site_events_visit_idx on proj_mmd.site_events (visit_id);

-- Nobody reads or writes the rows themselves. The site can only add through
-- record_site_events, and the team only sees totals from the two reports.
alter table proj_mmd.site_visits enable row level security;
alter table proj_mmd.site_events enable row level security;
revoke all on proj_mmd.site_visits, proj_mmd.site_events from public, anon, authenticated;

-- The same public pages as src/lib/analytics/paths.ts. Private links are never kept.
create or replace function proj_mmd.site_public_path(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(length(p) <= 200 and (
    p ~ '^/(about|mission|services|careers|contact(/testimonials)?|areas|getting-started|privacy|terms|accessibility|nondiscrimination|notice-of-privacy-practices)?$'
    or p ~ '^/(services|areas|careers)/[a-z0-9-]+$'), false)
$$;

create or replace function proj_mmd.record_site_events(p_events jsonb, p_visit jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  saved integer := 0;
  added integer;
  v_id text;
  v_kind text;
  v_path text;
  v_target text;
  v_at timestamptz;
  v_n integer;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 50 then return 0; end if;
  -- MMD's site sees far less than this. Past it, something is wrong, and the
  -- database has a size limit the whole CRM shares.
  if (select count(*) from proj_mmd.site_events where at > now() - interval '1 hour') > 5000 then return 0; end if;

  for e in select * from jsonb_array_elements(p_events) loop
    v_id := e ->> 'visit'; v_kind := e ->> 'kind'; v_path := e ->> 'path'; v_target := left(e ->> 'target', 120);
    continue when v_id is null or v_id !~ '^[A-Za-z0-9]{8,64}$';
    continue when coalesce(e ->> 'id', '') !~ '^[A-Za-z0-9._-]{8,96}$';
    continue when not proj_mmd.site_public_path(v_path);
    continue when v_kind is null or v_kind not in ('view', 'click', 'contact', 'form_start', 'scroll', 'time', 'outbound', 'download');
    continue when v_kind in ('click', 'contact', 'outbound', 'download') and (v_target is null or v_target like '%@%');
    continue when v_kind in ('scroll', 'time') and coalesce(e ->> 'n', '') !~ '^[1-9]\d{0,3}$';
    v_n := case when v_kind in ('scroll', 'time') then least((e ->> 'n')::integer, 1800) end;
    begin v_at := (e ->> 'at')::timestamptz; exception when others then v_at := null; end;
    -- A browser's clock can be wrong, so only a believable time is kept.
    if v_at is null or v_at > now() + interval '2 minutes' or v_at < now() - interval '1 hour' then v_at := now(); end if;

    insert into proj_mmd.site_visits (id, started_at, landing, source, medium, campaign, device, country, region, city)
    values (v_id, v_at, v_path, left(p_visit ->> 'source', 120), left(p_visit ->> 'medium', 80), left(p_visit ->> 'campaign', 80),
      case when p_visit ->> 'device' in ('phone', 'tablet', 'computer') then p_visit ->> 'device' end,
      left(p_visit ->> 'country', 2), left(p_visit ->> 'region', 3), left(p_visit ->> 'city', 60))
    on conflict (id) do nothing;

    if (select count(*) from proj_mmd.site_events where visit_id = v_id) >= 1000 then return saved; end if;
    insert into proj_mmd.site_events (id, visit_id, at, kind, path, target, area, n)
    values (e ->> 'id', v_id, v_at, v_kind, v_path,
      case when v_kind in ('click', 'contact', 'outbound', 'download') then v_target end,
      case when e ->> 'area' in ('header', 'page', 'footer', 'chat') then e ->> 'area' end, v_n)
    on conflict (id) do nothing;
    get diagnostics added = row_count;
    saved := saved + added;
  end loop;
  return saved;
end
$$;

-- Everything the analytics pages show for a run of whole New Jersey days, both
-- ends included, with the same totals for the days just before.
create or replace function proj_mmd.site_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t0 timestamptz := p_from::timestamp at time zone 'America/New_York';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'America/New_York';
  b0 timestamptz := (p_from - (p_to - p_from + 1))::timestamp at time zone 'America/New_York';
begin
  if not coalesce(proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']), false) then
    raise exception 'Website analytics are for administrators, operations and leadership.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'That period cannot be shown.' using errcode = '22023';
  end if;

  return (
    with v as (select * from proj_mmd.site_visits where started_at >= t0 and started_at < t1),
         e as (select * from proj_mmd.site_events where at >= t0 and at < t1),
         views as (select visit_id, count(*) n from e where kind = 'view' group by 1),
         page as (
           select path, count(*) filter (where kind = 'view') views, count(distinct visit_id) filter (where kind = 'view') visits,
             coalesce(sum(n) filter (where kind = 'time'), 0) seconds, count(*) filter (where kind = 'scroll' and n = 75) deep
           from e group by 1
         ),
         -- One or two visits from a small town could point to a person, so they are not named.
         town as (select city, region, count(*) n from v where country = 'US' and city is not null group by 1, 2),
         towns as (
           select case when n >= 3 then city || coalesce(', ' || region, '') else '' end k, sum(n) n from town group by 1
         )
    select jsonb_build_object(
      'now', proj_mmd.site_totals(t0, t1),
      'before', proj_mmd.site_totals(b0, t0),
      'since', (select min(started_at) from proj_mmd.site_visits),
      'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'visits', coalesce(a.n, 0), 'views', coalesce(b.n, 0)) order by d), '[]'::jsonb)
        from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
        left join (select (started_at at time zone 'America/New_York')::date as day, count(*) n from v group by 1) a on a.day = d::date
        left join (select (at at time zone 'America/New_York')::date as day, count(*) n from e where kind = 'view' group by 1) b on b.day = d::date),
      'hours', (select coalesce(jsonb_object_agg(h, n), '{}'::jsonb) from
        (select extract(hour from started_at at time zone 'America/New_York')::integer h, count(*) n from v group by 1) x),
      'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'medium', medium, 'n', n) order by n desc), '[]'::jsonb) from
        (select source, medium, count(*) n from v group by 1, 2 order by 3 desc limit 100) x),
      'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('k', campaign, 'n', n) order by n desc), '[]'::jsonb) from
        (select campaign, count(*) n from v where campaign is not null group by 1 order by 2 desc limit 10) x),
      'devices', (select coalesce(jsonb_object_agg(coalesce(device, 'unknown'), n), '{}'::jsonb) from (select device, count(*) n from v group by 1) x),
      'countries', (select coalesce(jsonb_agg(jsonb_build_object('k', country, 'n', n) order by n desc), '[]'::jsonb) from
        (select country, count(*) n from v where country is not null group by 1 order by 2 desc limit 8) x),
      'states', (select coalesce(jsonb_agg(jsonb_build_object('k', region, 'n', n) order by n desc), '[]'::jsonb) from
        (select region, count(*) n from v where country = 'US' and region is not null group by 1 order by 2 desc limit 8) x),
      'towns', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by n desc), '[]'::jsonb) from
        (select k, n from towns where k <> '' order by n desc limit 10) x),
      'small_towns', (select coalesce(sum(n), 0) from towns where k = ''),
      'landings', (select coalesce(jsonb_agg(jsonb_build_object('k', landing, 'n', n) order by n desc), '[]'::jsonb) from
        (select landing, count(*) n from v group by 1 order by 2 desc limit 10) x),
      'depth', (select jsonb_build_object('1', count(*) filter (where n = 1), '2', count(*) filter (where n = 2),
        '3', count(*) filter (where n between 3 and 4), '5', count(*) filter (where n >= 5)) from views),
      'pages', (select coalesce(jsonb_agg(to_jsonb(p) order by p.views desc), '[]'::jsonb) from (select * from page where views > 0 order by views desc limit 25) p),
      'clicks', (select coalesce(jsonb_agg(jsonb_build_object('target', target, 'area', area, 'n', n) order by n desc), '[]'::jsonb) from
        (select target, area, count(*) n from e where kind = 'click' group by 1, 2 order by 3 desc limit 25) x),
      'contacts', (select coalesce(jsonb_object_agg(target, n), '{}'::jsonb) from (select target, count(*) n from e where kind = 'contact' group by 1) x),
      'forms', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'area', area, 'n', n) order by n desc), '[]'::jsonb) from
        (select path, area, count(*) n from e where kind = 'form_start' group by 1, 2 order by 3 desc limit 10) x),
      'scroll', (select coalesce(jsonb_object_agg(n, c), '{}'::jsonb) from (select n, count(*) c from e where kind = 'scroll' group by 1) x),
      'left_for', (select coalesce(jsonb_agg(jsonb_build_object('k', target, 'n', n) order by n desc), '[]'::jsonb) from
        (select target, count(*) n from e where kind in ('outbound', 'download') group by 1 order by 2 desc limit 10) x)
    ));
end
$$;

create or replace function proj_mmd.site_totals(t0 timestamptz, t1 timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'visits', (select count(*) from proj_mmd.site_visits where started_at >= t0 and started_at < t1),
    'views', count(*) filter (where kind = 'view'),
    'clicks', count(*) filter (where kind = 'click'),
    'contacts', count(*) filter (where kind = 'contact'),
    'seconds', coalesce(sum(n) filter (where kind = 'time'), 0),
    -- Counted from the CRM's own records. They are never matched to a visit.
    'requests', (select count(*) from proj_mmd.inquiries where created_at >= t0 and created_at < t1 and service_interested is distinct from 'dsp-application')
      + (select count(*) from proj_mmd.bookings where created_at >= t0 and created_at < t1),
    'careers', (select count(*) from proj_mmd.inquiries where created_at >= t0 and created_at < t1 and service_interested = 'dsp-application')
      + (select count(*) from proj_mmd.applicants where created_at >= t0 and created_at < t1 and source = 'Website')
  ) from proj_mmd.site_events where at >= t0 and at < t1
$$;

-- The last 30 minutes, for the Live now page.
create or replace function proj_mmd.site_live()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']), false) then
    raise exception 'Website analytics are for administrators, operations and leadership.' using errcode = '42501';
  end if;
  return (
    with e as (select * from proj_mmd.site_events where at >= now() - interval '30 minutes')
    select jsonb_build_object(
      'at', now(),
      'visits', (select count(distinct visit_id) from e),
      'views', (select count(*) from e where kind = 'view'),
      'minutes', (select coalesce(jsonb_agg(jsonb_build_object('m', m, 'n', n) order by m), '[]'::jsonb) from
        (select date_trunc('minute', at) m, count(*) n from e where kind = 'view' group by 1) x),
      'pages', (select coalesce(jsonb_agg(jsonb_build_object('k', path, 'n', n) order by n desc), '[]'::jsonb) from
        (select path, count(distinct visit_id) n from e where kind = 'view' group by 1 order by 2 desc limit 8) x),
      'latest', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'path', path, 'target', target) order by at desc), '[]'::jsonb) from
        (select at, kind, path, target from e where kind not in ('time', 'scroll') order by at desc limit 20) x)
    ));
end
$$;

-- Thirteen months, so a month can be set beside the same month last year.
create or replace function proj_mmd.purge_site_visits()
returns integer language plpgsql security definer set search_path = '' as $$
declare gone integer;
begin
  delete from proj_mmd.site_visits where started_at < now() - interval '13 months';
  get diagnostics gone = row_count;
  return gone;
end
$$;

revoke all on function proj_mmd.site_public_path(text), proj_mmd.site_totals(timestamptz, timestamptz), proj_mmd.purge_site_visits(),
  proj_mmd.record_site_events(jsonb, jsonb), proj_mmd.site_report(date, date), proj_mmd.site_live() from public, anon, authenticated;
grant execute on function proj_mmd.record_site_events(jsonb, jsonb) to anon, authenticated;
grant execute on function proj_mmd.site_report(date, date), proj_mmd.site_live() to authenticated;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available here (%). Schedule purge_site_visits another way.', sqlerrm;
    return;
  end;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_site_visits_purge';
  perform cron.schedule('mmd_site_visits_purge', '40 7 * * *', $c$ select proj_mmd.purge_site_visits() $c$);
end $$;

-- ===== 20261229210000_request_alerts =====
-- Tells the team when a request comes in from the website, and each weekday
-- morning when one has waited longer than the one business day the site promises.
--
-- An alert holds a kind, a count and which record to open. It never holds a
-- name, a message or anything else a visitor typed.
--
-- Apply this BEFORE deploying the pages that read it.

create table if not exists proj_mmd.team_alerts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('request', 'booking', 'application', 'unanswered', 'license')),
  about      uuid,
  n          integer not null default 1 check (n > 0),
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists team_alerts_user on proj_mmd.team_alerts (user_id, created_at desc);

alter table proj_mmd.team_alerts enable row level security;
revoke all on proj_mmd.team_alerts from public, anon, authenticated;
grant select on proj_mmd.team_alerts to authenticated;
grant update (read_at) on proj_mmd.team_alerts to authenticated;

drop policy if exists team_alerts_own_read on proj_mmd.team_alerts;
create policy team_alerts_own_read on proj_mmd.team_alerts for select to authenticated
  using (user_id = (select auth.uid()) and proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists team_alerts_own_mark on proj_mmd.team_alerts;
create policy team_alerts_own_mark on proj_mmd.team_alerts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- One alert each. An alert about one record gets its own row. A counted one
-- (p_about is null) updates the unread row instead of piling up: p_add adds to
-- its count, otherwise the count is replaced.
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

-- A request must be saved even if its alert cannot be.
create or replace function proj_mmd.trg_alert_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if tg_table_name = 'applications' then
      -- Somebody signed in is importing or adding these, so they already know.
      if (select auth.uid()) is null then perform proj_mmd.raise_alert('application', null, 1, true); end if;
    else
      perform proj_mmd.raise_alert(case tg_table_name when 'bookings' then 'booking' else 'request' end, new.id, 1);
    end if;
  exception when others then
    raise warning 'alert not raised for %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;
revoke all on function proj_mmd.trg_alert_new() from public, anon, authenticated;

drop trigger if exists alert_new_inquiry on proj_mmd.inquiries;
create trigger alert_new_inquiry after insert on proj_mmd.inquiries for each row execute function proj_mmd.trg_alert_new();
drop trigger if exists alert_new_booking on proj_mmd.bookings;
create trigger alert_new_booking after insert on proj_mmd.bookings for each row execute function proj_mmd.trg_alert_new();
drop trigger if exists alert_new_application on proj_mmd.applications;
create trigger alert_new_application after insert on proj_mmd.applications for each row execute function proj_mmd.trg_alert_new();

-- ─── When each request was first answered ──────────────────────────────────

alter table proj_mmd.inquiries add column if not exists answered_at timestamptz;
alter table proj_mmd.bookings  add column if not exists answered_at timestamptz;

create or replace function proj_mmd.trg_answered() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('new', 'requested') then new.answered_at := null;
  elsif tg_op = 'UPDATE' and old.status in ('new', 'requested') then new.answered_at := now();
  elsif tg_op = 'UPDATE' then new.answered_at := old.answered_at;
  else new.answered_at := null;
  end if;
  return new;
end $$;
drop trigger if exists answered on proj_mmd.inquiries;
create trigger answered before insert or update on proj_mmd.inquiries for each row execute function proj_mmd.trg_answered();
drop trigger if exists answered on proj_mmd.bookings;
create trigger answered before insert or update on proj_mmd.bookings for each row execute function proj_mmd.trg_answered();

-- ─── The morning check ─────────────────────────────────────────────────────

-- One business day later at the same time of day in New Jersey. Same rule as
-- replyLate() in src/lib/crm/alerts.ts; tests/request-alerts-db.test.mjs checks
-- that the two agree.
create or replace function proj_mmd.reply_due(p_from timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (proj_mmd.add_business_days((p_from at time zone 'America/New_York')::date, 1)
          + (p_from at time zone 'America/New_York')::time) at time zone 'America/New_York'
$$;

create or replace function proj_mmd.run_request_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_late integer;
begin
  select (select count(*) from proj_mmd.inquiries
           where status = 'new' and created_at > now() - interval '30 days' and proj_mmd.reply_due(created_at) < now())
       + (select count(*) from proj_mmd.bookings
           where status = 'requested' and created_at > now() - interval '30 days' and proj_mmd.reply_due(created_at) < now())
    into v_late;
  if v_late > 0 then perform proj_mmd.raise_alert('unanswered', null, v_late); end if;
  delete from proj_mmd.team_alerts where created_at < now() - interval '90 days';
  return v_late;
end $$;
revoke all on function proj_mmd.run_request_check() from public, anon, authenticated;

-- 13:00 UTC is 8 AM in New Jersey, 9 AM in summer. Weekdays only.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_request_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_request_check';
  perform cron.schedule('mmd_request_check', '0 13 * * 1-5', $c$ select proj_mmd.run_request_check() $c$);
end $$;

-- ===== 20261229220000_staff_licenses =====
-- Licenses and other papers that run out: CPR and First Aid, driver's license,
-- auto insurance, vehicle registration, a professional license if they hold one,
-- and anything else the office names.
--
-- Expiry dates only. No license number, no policy number and no copy: there is
-- no column for them here and there must not be one. Those stay in the employee file.
--
-- Needs 20261229210000_request_alerts.sql. Apply this BEFORE deploying the pages that read it.

-- Null means nobody has asked yet.
alter table proj_mmd.employees add column if not exists drives boolean;

create table if not exists proj_mmd.staff_licenses (
  employee_id uuid not null references proj_mmd.employees(id) on delete cascade,
  -- cpr, drivers_license, auto_insurance, registration, professional, or the name the office gave it.
  kind        text not null check (char_length(kind) between 2 and 60),
  expires_on  date not null,
  checked_on  date,          -- the day someone at the office saw the card or paper
  reminded    integer,       -- the last mark a reminder went out for: 60, 30, 7, or 0 once it ran out
  updated_by  uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (employee_id, kind)
);

create or replace function proj_mmd.trg_staff_licenses_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.employee_id, new.kind, new.expires_on) is distinct from (old.employee_id, old.kind, old.expires_on) then new.reminded := null; end if;
  if tg_op = 'INSERT' or new.expires_on is distinct from old.expires_on or new.checked_on is distinct from old.checked_on then
    new.updated_at := now();
    new.updated_by := (select auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists staff_licenses_touch on proj_mmd.staff_licenses;
create trigger staff_licenses_touch before insert or update on proj_mmd.staff_licenses
  for each row execute function proj_mmd.trg_staff_licenses_touch();

alter table proj_mmd.staff_licenses enable row level security;
revoke all on proj_mmd.staff_licenses from public, anon, authenticated;
grant select, delete on proj_mmd.staff_licenses to authenticated;
grant insert (employee_id, kind, expires_on, checked_on), update (employee_id, kind, expires_on, checked_on) on proj_mmd.staff_licenses to authenticated;

drop policy if exists staff_licenses_read on proj_mmd.staff_licenses;
create policy staff_licenses_read on proj_mmd.staff_licenses for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists staff_licenses_write on proj_mmd.staff_licenses;
create policy staff_licenses_write on proj_mmd.staff_licenses for all to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- CPR dates already on the training list come across, so nobody types them twice.
insert into proj_mmd.staff_licenses (employee_id, kind, expires_on)
select employee_id, 'cpr', max(expires_on) from proj_mmd.trainings
where name ~* '\mcpr\M' and expires_on is not null and employee_id is not null
group by employee_id
on conflict do nothing;

-- What needs attention: missing, run out, or running out within 60 days. Same
-- rules as licenseDue() in src/lib/crm/licenses.ts; tests/licenses-db.test.mjs
-- checks that the two agree.
create or replace function proj_mmd.license_due(p_today date)
returns table (employee_id uuid, kind text, expires_on date, mark integer)
language sql stable set search_path = '' as $$
  with staff as (
    select id, employment, start_date, coalesce(drives, false) as drives from proj_mmd.employees
    where employment in ('onboarding', 'active') and coalesce(ended_on > p_today, true)
  ), need as (
    -- CPR and First Aid is due before anyone works alone, so a new hire who has
    -- not started yet is not chased for it here.
    select id, 'cpr' as kind from staff where employment = 'active' or start_date <= p_today
    union all
    select s.id, k from staff s, unnest(array['drivers_license', 'auto_insurance', 'registration']) k where s.drives
  ), held as (
    select l.employee_id, l.kind, l.expires_on from proj_mmd.staff_licenses l join staff s on s.id = l.employee_id
    where s.drives or l.kind not in ('drivers_license', 'auto_insurance', 'registration')
  )
  select coalesce(n.id, h.employee_id), coalesce(n.kind, h.kind), h.expires_on,
         case when h.expires_on is null then null
              when h.expires_on < p_today then 0
              when h.expires_on <= p_today + 7 then 7
              when h.expires_on <= p_today + 30 then 30
              else 60 end
  from need n full join held h on h.employee_id = n.id and h.kind = n.kind
  where h.expires_on is null or h.expires_on <= p_today + 60
$$;
revoke all on function proj_mmd.license_due(date) from public, anon;
grant execute on function proj_mmd.license_due(date) to authenticated;

-- One alert with a count when something passes 60, 30 or 7 days, or runs out.
-- Each mark is told once. A new expiry date starts it again.
create or replace function proj_mmd.run_license_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare n_new integer;
begin
  with passed as (
    update proj_mmd.staff_licenses l set reminded = d.mark
    from proj_mmd.license_due((now() at time zone 'America/New_York')::date) d
    where d.employee_id = l.employee_id and d.kind = l.kind and d.mark is not null
      and (l.reminded is null or d.mark < l.reminded)
    returning 1
  ) select count(*) into n_new from passed;
  if n_new > 0 then perform proj_mmd.raise_alert('license', null, n_new, true); end if;
  return n_new;
end $$;
revoke all on function proj_mmd.run_license_check() from public, anon, authenticated;

-- 12:10 UTC is 7:10 AM in New Jersey, 8:10 AM in summer, after the CDS check.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_license_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_license_check';
  perform cron.schedule('mmd_license_check', '10 12 * * *', $c$ select proj_mmd.run_license_check() $c$);
end $$;

-- ===== 20261229230000_state_courses =====
-- Deadlines for the state's required courses, worked out from the start date.
--
-- A finished course is a row on the training list with its course key set, so
-- there is one list of training and not two. Deadlines are worked out, never
-- stored: change the start date and they move.
--
-- Needs 20261229220000_staff_licenses.sql. Apply this BEFORE deploying the pages that read it.

-- Null means go by the job title: direct support staff take the state courses.
alter table proj_mmd.employees add column if not exists state_courses boolean;
alter table proj_mmd.trainings add column if not exists course text;
create index if not exists trainings_course on proj_mmd.trainings (employee_id, course) where course is not null;

-- Records already typed on the training list. Same names as courseFromName() in src/lib/crm/courses.ts.
update proj_mmd.trainings set course = case
  when name ~* 'failure to report'     then 'failure_to_report'
  when name ~* 'abuse.*neglect'        then 'pane'
  when name ~* 'danielle'              then 'danielles_law'
  when name ~* 'komninos'              then 'komninos'
  when name ~* 'incident reporting'    then 'incident_reporting'
  when name ~* 'universal precautions' then 'universal_precautions'
  when name ~* 'hipaa'                 then 'hipaa'
end where course is null;

-- The last mark each person's course was told at: 14, 3, or 0 once it is late.
create table if not exists proj_mmd.course_reminders (
  employee_id uuid not null references proj_mmd.employees(id) on delete cascade,
  course      text not null,
  due_on      date not null,
  mark        integer not null,
  primary key (employee_id, course)
);
alter table proj_mmd.course_reminders enable row level security;
revoke all on proj_mmd.course_reminders from public, anon, authenticated;

-- The day a late onboarding pack was told, by the due date it had.
alter table proj_mmd.assignments add column if not exists late_told date;

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack'));

create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

-- Late, or due within 14 days. Same rules as courseDue() in src/lib/crm/courses.ts;
-- tests/courses-db.test.mjs checks that the two agree.
create or replace function proj_mmd.course_due(p_today date)
returns table (employee_id uuid, course text, due_on date, mark integer)
language sql stable set search_path = '' as $$
  with list (key, days, yearly) as (values
    ('danielles_law', -1, false), ('komninos', -1, false), ('incident_reporting', -1, false), ('orientation', -1, false),
    ('failure_to_report', 60, false), ('pane', 60, false), ('life_threatening', 60, false), ('basic_safety', 60, false),
    ('specialized', 60, false), ('fire', 60, true), ('documentation', 60, false),
    ('universal_precautions', 90, true), ('professionalism', 90, false), ('intro_dd', 90, false), ('person_centered', 90, false),
    ('hipaa', 90, false), ('families', 90, false), ('rights', 90, false), ('hcbs', 90, false),
    ('health_wellness', 120, false), ('cultural', 120, false), ('behavior', 120, false), ('dual_diagnosis', 120, false),
    ('trauma', 180, false), ('communicate', 180, false),
    ('medication', null, false), ('med_practicum', null, true), ('behavior_plans', null, false), ('crisis', null, false)
  ), staff as (
    select id, employment, start_date from proj_mmd.employees
    where employment in ('onboarding', 'active') and coalesce(ended_on > p_today, true)
      and coalesce(state_courses, job_title ~* 'direct support|\mdsp\M', false)
  ), finished as (
    select t.employee_id, t.course, max(t.completed_on) as completed_on from proj_mmd.trainings t
    where t.course is not null and t.completed_on is not null group by 1, 2
  ), due as (
    select s.id, l.key,
      case
        when f.completed_on is not null then case when l.yearly then (f.completed_on + interval '1 year')::date end
        when l.days is null then null
        when l.key = 'failure_to_report' and (s.start_date < '2027-01-01' or (s.start_date is null and s.employment = 'active')) then date '2026-12-31'
        when s.start_date >= '2026-07-01' then s.start_date + l.days
      end as due_on
    from staff s cross join list l left join finished f on f.employee_id = s.id and f.course = l.key
  )
  select id, key, due_on, case when due_on < p_today then 0 when due_on <= p_today + 3 then 3 else 14 end
  from due where due_on <= p_today + 14
$$;
revoke all on function proj_mmd.course_due(date) from public, anon;
grant execute on function proj_mmd.course_due(date) to authenticated;

-- Each course is told once at 14 days, once at 3, and once when it is late.
-- A new due date starts it again. Onboarding packs are told once, when they pass their due date.
create or replace function proj_mmd.run_course_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  n_courses integer;
  n_packs integer;
begin
  with told as (
    insert into proj_mmd.course_reminders as r (employee_id, course, due_on, mark)
    select d.employee_id, d.course, d.due_on, d.mark from proj_mmd.course_due(v_today) d
    on conflict (employee_id, course) do update set due_on = excluded.due_on, mark = excluded.mark
      where r.due_on <> excluded.due_on or excluded.mark < r.mark
    returning 1
  ) select count(*) into n_courses from told;
  if n_courses > 0 then perform proj_mmd.raise_alert('course', null, n_courses, true); end if;

  with told as (
    update proj_mmd.assignments a set late_told = a.due_on
    where a.status in ('sent', 'in_progress') and a.due_on < v_today and a.late_told is distinct from a.due_on
    returning 1
  ) select count(*) into n_packs from told;
  if n_packs > 0 then perform proj_mmd.raise_alert('pack', null, n_packs, true); end if;
  return n_courses + n_packs;
end $$;
revoke all on function proj_mmd.run_course_check() from public, anon, authenticated;

-- 12:20 UTC is 7:20 AM in New Jersey, 8:20 AM in summer, after the license check.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_course_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_course_check';
  perform cron.schedule('mmd_course_check', '20 12 * * *', $c$ select proj_mmd.run_course_check() $c$);
end $$;

-- ===== 20261230000000_follow_ups =====
-- Follow up dates for job applicants and website requests, and a log of who was
-- contacted. Applicants were view only until now: operations could not move one
-- to the next stage. This lets them.
--
-- The log keeps how someone was contacted and what came of it. There is no
-- column for what was said, and there must not be one.
--
-- Needs 20261229230000_state_courses.sql. Apply this BEFORE deploying the pages that read it.

alter table proj_mmd.applications
  add column if not exists follow_up_on     date,
  add column if not exists last_contact_at  timestamptz,
  add column if not exists contact_attempts integer not null default 0,
  add column if not exists archive_reason   text;
alter table proj_mmd.inquiries
  add column if not exists follow_up_on     date,
  add column if not exists last_contact_at  timestamptz,
  add column if not exists contact_attempts integer not null default 0;

create table if not exists proj_mmd.contact_log (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid references proj_mmd.applications(id) on delete cascade,
  inquiry_id     uuid references proj_mmd.inquiries(id) on delete cascade,
  how            text not null check (how in ('call', 'text', 'email', 'in_person')),
  outcome        text not null check (outcome in ('reached', 'left_message', 'no_answer')),
  by_user        uuid default auth.uid() references auth.users(id) on delete set null,
  at             timestamptz not null default now(),
  check (num_nonnulls(application_id, inquiry_id) = 1)
);
create index if not exists contact_log_application on proj_mmd.contact_log (application_id, at desc) where application_id is not null;
create index if not exists contact_log_inquiry on proj_mmd.contact_log (inquiry_id, at desc) where inquiry_id is not null;

alter table proj_mmd.contact_log enable row level security;
revoke all on proj_mmd.contact_log from public, anon, authenticated;
grant select on proj_mmd.contact_log to authenticated;
-- by_user and at fill themselves in, so nobody can log a call as somebody else.
grant insert (application_id, inquiry_id, how, outcome) on proj_mmd.contact_log to authenticated;
drop policy if exists contact_log_read on proj_mmd.contact_log;
create policy contact_log_read on proj_mmd.contact_log for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops', 'leadership']));
drop policy if exists contact_log_add on proj_mmd.contact_log;
create policy contact_log_add on proj_mmd.contact_log for insert to authenticated
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- The log keeps the count and the last contact right, whoever writes to it.
create or replace function proj_mmd.trg_contact_logged() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update proj_mmd.applications set contact_attempts = contact_attempts + 1, last_contact_at = new.at where id = new.application_id;
  update proj_mmd.inquiries set contact_attempts = contact_attempts + 1, last_contact_at = new.at where id = new.inquiry_id;
  return null;
end $$;
revoke all on function proj_mmd.trg_contact_logged() from public, anon, authenticated;
drop trigger if exists contact_logged on proj_mmd.contact_log;
create trigger contact_logged after insert on proj_mmd.contact_log
  for each row execute function proj_mmd.trg_contact_logged();

grant select, update on proj_mmd.applications to authenticated;
drop policy if exists applications_office_edit on proj_mmd.applications;
create policy applications_office_edit on proj_mmd.applications for update to authenticated
  using (proj_mmd.has_role('mmd', array['admin', 'ops']))
  with check (proj_mmd.has_role('mmd', array['admin', 'ops']));

-- Everyone new gets a date: the next business day, counted from the day they came in.
create or replace function proj_mmd.trg_first_follow_up() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.follow_up_on is null then
    -- An old application that is imported late is not suddenly overdue.
    new.follow_up_on := greatest(
      proj_mmd.add_business_days((new.created_at at time zone 'America/New_York')::date, 1),
      (now() at time zone 'America/New_York')::date);
  end if;
  return new;
end $$;
drop trigger if exists first_follow_up on proj_mmd.inquiries;
create trigger first_follow_up before insert on proj_mmd.inquiries
  for each row when (new.status = 'new') execute function proj_mmd.trg_first_follow_up();
drop trigger if exists first_follow_up on proj_mmd.applications;
create trigger first_follow_up before insert on proj_mmd.applications
  for each row when (new.stage = 'new') execute function proj_mmd.trg_first_follow_up();

-- What came in during the last two weeks and is still open is due today. Older
-- ones show under No date, so the first morning is not a wall of old names.
update proj_mmd.inquiries set follow_up_on = (now() at time zone 'America/New_York')::date
  where follow_up_on is null and status in ('new', 'contacted', 'qualified') and created_at > now() - interval '14 days';
update proj_mmd.applications set follow_up_on = (now() at time zone 'America/New_York')::date
  where follow_up_on is null and stage in ('new', 'screening', 'ready', 'with_coordinator', 'appointment_set') and created_at > now() - interval '14 days';

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack', 'follow_up'));

create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

-- How many follow ups are due today or late, each weekday morning.
create or replace function proj_mmd.run_follow_up_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  n integer;
begin
  select (select count(*) from proj_mmd.applications
          where follow_up_on <= v_today and stage in ('new', 'screening', 'ready', 'with_coordinator', 'appointment_set'))
       + (select count(*) from proj_mmd.inquiries
          where follow_up_on <= v_today and status in ('new', 'contacted', 'qualified')) into n;
  if n > 0 then perform proj_mmd.raise_alert('follow_up', null, n);
  else delete from proj_mmd.team_alerts where kind = 'follow_up' and read_at is null; end if;
  return n;
end $$;
revoke all on function proj_mmd.run_follow_up_check() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_follow_up_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_follow_up_check';
  perform cron.schedule('mmd_follow_up_check', '5 13 * * 1-5', $c$ select proj_mmd.run_follow_up_check() $c$);
end $$;

-- ===== 20261230010000_sources_and_hires =====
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

-- ===== 20261230020000_access_and_log =====
-- Two things: an administrator can switch off an area for one person, and
-- every change to a record is logged with who made it.
--
-- The rules here are RESTRICTIVE, so they only ever take away. Someone who
-- could not see a table before still cannot.
--
-- Needs 20261230010000_sources_and_hires.sql. Apply this BEFORE deploying the pages.

alter table proj_mmd.team_roles add column if not exists areas_off text[] not null default '{}';
alter table proj_mmd.team_roles drop constraint if exists team_roles_areas_off;
alter table proj_mmd.team_roles add constraint team_roles_areas_off check (areas_off <@ array['requests', 'applicants', 'staff']);

-- An administrator is never shut out, whatever the list says.
create or replace function proj_mmd.my_areas_off() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select areas_off from proj_mmd.team_roles where user_id = auth.uid() and role <> 'admin'), '{}');
$$;
revoke all on function proj_mmd.my_areas_off() from public, anon;
grant execute on function proj_mmd.my_areas_off() to authenticated;

do $$
declare r record; v_kind "char";
begin
  for r in select * from (values
    ('inquiries', 'requests'), ('bookings', 'requests'), ('contacts', 'requests'),
    ('applicants', 'applicants'), ('applications', 'applicants'),
    ('employees', 'staff'), ('cds_access', 'staff'), ('staff_licenses', 'staff'), ('trainings', 'staff'), ('assignments', 'staff')
  ) v(tab, area) loop
    select relkind into v_kind from pg_class where oid = to_regclass('proj_mmd.' || r.tab);
    if v_kind is null then
      raise notice 'proj_mmd.% is not here, skipped', r.tab;
    elsif v_kind <> 'r' then
      raise exception 'proj_mmd.% is a view, so a policy cannot protect it. Stop and look before going on.', r.tab;
    else
      execute format('drop policy if exists area_off on proj_mmd.%I', r.tab);
      execute format('create policy area_off on proj_mmd.%I as restrictive for all to authenticated
        using (not %L = any((select proj_mmd.my_areas_off())::text[]))', r.tab, r.area);
    end if;
  end loop;
end $$;
drop policy if exists area_off on proj_mmd.contact_log;
create policy area_off on proj_mmd.contact_log as restrictive for all to authenticated
  using (not (case when application_id is null then 'requests' else 'applicants' end) = any((select proj_mmd.my_areas_off())::text[]));

-- The bell follows the same switches. The morning follow up count covers both lists.
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
  v_areas text[] := case when p_kind = 'application' then array['applicants'] when p_kind in ('license', 'course', 'pack') then array['staff']
                         when p_kind = 'follow_up' then array['requests', 'applicants'] else array['requests'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (tr.role = 'admin' or not tr.areas_off && v_areas)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

-- ── Who changed what ──
-- The names of the fields only. The old and new values are not kept, so the
-- log can never hold something that should not be in it.
create or replace function proj_mmd.trg_log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new    jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old    jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row    jsonb := coalesce(v_new, v_old);
  v_fields text[];
begin
  -- Website forms and the daily checks have nobody signed in, and are not changes by staff.
  if auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_fields
      from jsonb_object_keys(v_new) k
     where v_new -> k is distinct from v_old -> k
       and k not in ('updated_at', 'last_contact_at', 'contact_attempts', 'closed_from', 'answered_at', 'handled_at', 'reminded', 'checked_by', 'updated_by');
    if v_fields is null then return null; end if;
  end if;
  insert into proj_mmd.activity_log (actor_id, verb, entity_type, entity_id, meta)
  values (auth.uid(), case tg_op when 'INSERT' then 'added' when 'UPDATE' then 'changed' else 'deleted' end, tg_argv[0],
          coalesce(v_row ->> 'employee_id', v_row ->> 'user_id', v_row ->> 'id')::uuid,
          case when v_fields is null then '{}'::jsonb else jsonb_build_object('fields', to_jsonb(v_fields)) end);
  return null;
end $$;
revoke all on function proj_mmd.trg_log_change() from public, anon, authenticated;

do $$
declare r record;
begin
  -- New applicants and new team members are already logged by the functions that add them.
  for r in select * from (values
    ('employees', 'employee', 'insert or update or delete'), ('cds_access', 'cds_access', 'insert or update or delete'),
    ('staff_licenses', 'staff_license', 'insert or update or delete'), ('trainings', 'training', 'insert or update or delete'),
    ('applications', 'application', 'update or delete'), ('inquiries', 'inquiry', 'update or delete'), ('bookings', 'booking', 'update or delete'),
    ('team_roles', 'team_role', 'update')
  ) v(tab, thing, ops) loop
    execute format('drop trigger if exists log_change on proj_mmd.%I', r.tab);
    execute format('create trigger log_change after %s on proj_mmd.%I for each row execute function proj_mmd.trg_log_change(%L)', r.ops, r.tab, r.thing);
  end loop;
end $$;
create index if not exists activity_log_actor on proj_mmd.activity_log (actor_id, created_at desc);

-- ===== 20261230030000_exclusion_checks =====
-- Monthly exclusion checks on five lists, for staff, board members and vendors.
-- Each row says who was checked, on which list, the result, the day and by
-- whom. A row can be corrected, which is logged, but never deleted.
--
-- Needs 20261230020000_access_and_log.sql. Apply this BEFORE deploying the page.

create table if not exists proj_mmd.exclusion_others (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (char_length(full_name) between 1 and 120),
  kind       text not null check (kind in ('board', 'vendor')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists proj_mmd.exclusion_checks (
  id          uuid primary key default gen_random_uuid(),
  month       date not null check (extract(day from month) = 1),
  source      text not null check (source in ('nj_medicaid', 'oig', 'nj_treasury', 'nj_dca', 'nj_doh')),
  -- Restrict, not cascade: the checks have to outlast the person.
  employee_id uuid references proj_mmd.employees(id) on delete restrict,
  other_id    uuid references proj_mmd.exclusion_others(id) on delete restrict,
  result      text not null check (result in ('clear', 'match')),
  checked_on  date not null default (now() at time zone 'America/New_York')::date,
  checked_by  uuid references auth.users(id) on delete set null,
  check (num_nonnulls(employee_id, other_id) = 1),
  constraint exclusion_checks_once unique nulls not distinct (month, source, employee_id, other_id)
);
create index if not exists exclusion_checks_employee on proj_mmd.exclusion_checks (employee_id, month desc) where employee_id is not null;

-- The day and the person fill themselves in, and only the current month can be
-- recorded, so nobody can fill in a month that was missed.
create or replace function proj_mmd.trg_exclusion_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'America/New_York')::date;
begin
  if new.month <> date_trunc('month', v_today)::date or (tg_op = 'UPDATE' and old.month <> new.month) then
    raise exception 'Only this month can be recorded.';
  end if;
  new.checked_on := v_today;
  new.checked_by := auth.uid();
  return new;
end $$;
revoke all on function proj_mmd.trg_exclusion_check() from public, anon, authenticated;
drop trigger if exists exclusion_check on proj_mmd.exclusion_checks;
create trigger exclusion_check before insert or update of month, source, employee_id, other_id, result on proj_mmd.exclusion_checks
  for each row execute function proj_mmd.trg_exclusion_check();
drop trigger if exists log_change on proj_mmd.exclusion_checks;
create trigger log_change after update on proj_mmd.exclusion_checks
  for each row when (old.result is distinct from new.result) execute function proj_mmd.trg_log_change('exclusion_check');

do $$
declare t text;
begin
  foreach t in array array['exclusion_others', 'exclusion_checks'] loop
    execute format('alter table proj_mmd.%I enable row level security', t);
    execute format('revoke all on proj_mmd.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on proj_mmd.%I to authenticated', t);
    execute format('drop policy if exists team_read on proj_mmd.%I', t);
    execute format('create policy team_read on proj_mmd.%I for select to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'', ''leadership'']))', t);
    execute format('drop policy if exists office_add on proj_mmd.%I', t);
    execute format('create policy office_add on proj_mmd.%I for insert to authenticated with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
    execute format('drop policy if exists office_edit on proj_mmd.%I', t);
    execute format('create policy office_edit on proj_mmd.%I for update to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops''])) with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
    execute format('drop policy if exists area_off on proj_mmd.%I', t);
    execute format('create policy area_off on proj_mmd.%I as restrictive for all to authenticated using (not ''staff'' = any((select proj_mmd.my_areas_off())::text[]))', t);
  end loop;
end $$;

-- Same rules as exclusionLeft() in src/lib/crm/exclusions.ts.
create or replace function proj_mmd.exclusion_left(p_today date) returns integer
language sql stable security definer set search_path = '' as $$
  with people as (
    select e.id, false as other, e.start_date from proj_mmd.employees e
     where e.employment in ('onboarding', 'active') and (e.ended_on is null or e.ended_on > p_today)
    union all
    select o.id, true, null from proj_mmd.exclusion_others o where o.active
  )
  select count(*)::integer from people p
   where (select count(distinct c.source) from proj_mmd.exclusion_checks c
           where coalesce(c.employee_id, c.other_id) = p.id and c.month = date_trunc('month', p_today)::date) < 5
     and (extract(day from p_today) >= 20
          or (not p.other and p.start_date <= p_today + 7
              and not exists (select 1 from proj_mmd.exclusion_checks c
                               where coalesce(c.employee_id, c.other_id) = p.id and c.month < date_trunc('month', p_today)::date)));
$$;
revoke all on function proj_mmd.exclusion_left(date) from public, anon, authenticated;

alter table proj_mmd.team_alerts drop constraint if exists team_alerts_kind_check;
alter table proj_mmd.team_alerts add constraint team_alerts_kind_check
  check (kind in ('request', 'booking', 'application', 'unanswered', 'license', 'course', 'pack', 'follow_up', 'exclusion'));
create or replace function proj_mmd.raise_alert(p_kind text, p_about uuid, p_n integer, p_add boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[] := case when p_kind in ('application', 'license', 'course', 'pack', 'follow_up', 'exclusion') then array['admin', 'ops'] else array['admin', 'ops', 'leadership'] end;
  v_areas text[] := case when p_kind = 'application' then array['applicants'] when p_kind in ('license', 'course', 'pack', 'exclusion') then array['staff']
                         when p_kind = 'follow_up' then array['requests', 'applicants'] else array['requests'] end;
begin
  if p_about is null then
    -- Two at the same moment must not both decide there is no unread row yet.
    perform pg_advisory_xact_lock(hashtext('proj_mmd.raise_alert.' || p_kind));
    update proj_mmd.team_alerts set n = case when p_add then n + p_n else p_n end, created_at = now()
      where kind = p_kind and about is null and read_at is null;
  end if;
  insert into proj_mmd.team_alerts (user_id, kind, about, n)
  select distinct tr.user_id, p_kind, p_about, p_n
  from proj_mmd.team_roles tr
  where tr.role = any(v_roles)
    and (tr.role = 'admin' or not tr.areas_off && v_areas)
    and (p_about is not null or not exists (
      select 1 from proj_mmd.team_alerts a
      where a.user_id = tr.user_id and a.kind = p_kind and a.about is null and a.read_at is null));
end $$;
revoke all on function proj_mmd.raise_alert(text, uuid, integer, boolean) from public, anon, authenticated;

create or replace function proj_mmd.run_exclusion_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := proj_mmd.exclusion_left((now() at time zone 'America/New_York')::date);
begin
  if n > 0 then perform proj_mmd.raise_alert('exclusion', null, n);
  else delete from proj_mmd.team_alerts where kind = 'exclusion' and read_at is null; end if;
  return n;
end $$;
revoke all on function proj_mmd.run_exclusion_check() from public, anon, authenticated;
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_exclusion_check another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_exclusion_check';
  perform cron.schedule('mmd_exclusion_check', '20 13 * * 1-5', $c$ select proj_mmd.run_exclusion_check() $c$);
end $$;

-- ===== 20261230040000_documents_and_reports =====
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

-- ===== 20261230050000_alert_emails =====
-- Emails the bell's alerts to the people an administrator picks.
--
-- An email holds a kind and a count, like the alert it comes from. The website
-- sends it through Microsoft 365. This part keeps the list of what is waiting,
-- and tells the website when there is something to send.
--
-- Nobody gets an email until an administrator ticks them in Settings and makes
-- the sending key. Apply this BEFORE deploying the pages that read it.

alter table proj_mmd.team_roles add column if not exists email_alerts text[] not null default '{}';
alter table proj_mmd.team_roles drop constraint if exists team_roles_email_alerts;
alter table proj_mmd.team_roles add constraint team_roles_email_alerts check (email_alerts <@ array['new', 'morning']);

create table if not exists proj_mmd.alert_emails (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  alert_id   uuid references proj_mmd.team_alerts(id) on delete cascade,
  kind       text not null,
  n          integer not null default 1 check (n > 0),
  created_at timestamptz not null default now(),
  taken_at   timestamptz,
  tries      integer not null default 0,
  sent_at    timestamptz
);
create index if not exists alert_emails_waiting on proj_mmd.alert_emails (created_at) where sent_at is null;
create index if not exists alert_emails_alert on proj_mmd.alert_emails (alert_id);
create index if not exists alert_emails_person on proj_mmd.alert_emails (user_id, sent_at);
alter table proj_mmd.alert_emails enable row level security;
revoke all on proj_mmd.alert_emails from public, anon, authenticated;

-- One row. The key is kept only as a SHA-256, like the applicant feed keys.
-- One row. Supabase's API refuses an update with no where, so each one says where true.
create table if not exists proj_mmd.alert_email_setup (
  only_row      boolean primary key default true check (only_row),
  send_url      text not null default 'https://crm.mmdcommunitycare.com/api/alert-emails',
  key_hash      text,
  key_made_at   timestamptz,
  last_sent_at  timestamptz,
  last_error    text,
  last_error_at timestamptz
);
insert into proj_mmd.alert_email_setup default values on conflict do nothing;
alter table proj_mmd.alert_email_setup enable row level security;
revoke all on proj_mmd.alert_email_setup from public, anon, authenticated;
grant select (key_made_at, last_sent_at, last_error, last_error_at) on proj_mmd.alert_email_setup to authenticated;
drop policy if exists alert_email_setup_read on proj_mmd.alert_email_setup;
create policy alert_email_setup_read on proj_mmd.alert_email_setup for select to authenticated
  using (proj_mmd.has_role('mmd', array['admin']));

-- Which tick covers which alert. Same list as emailGroup() in src/lib/crm/alert-mail.ts;
-- tests/alert-emails-db.test.mjs checks that the two agree.
create or replace function proj_mmd.alert_email_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case when p_kind in ('request', 'booking', 'application') then 'new' when p_kind = 'test' then 'test' else 'morning' end
$$;

-- ── Telling the website ──
-- The call holds nothing. It only asks the website to come and look, and
-- pg_net sends it after the alert itself is safely saved.
create or replace function proj_mmd.wake_alert_emails() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  if current_setting('proj_mmd.woke', true) = txid_current()::text then return false; end if;
  select send_url into v_url from proj_mmd.alert_email_setup where key_hash is not null;
  if v_url is null or to_regnamespace('net') is null then return false; end if;
  if not exists (select 1 from proj_mmd.alert_emails where sent_at is null and tries < 6 and created_at > now() - interval '1 day') then return false; end if;
  perform set_config('proj_mmd.woke', txid_current()::text, true);
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, timeout_milliseconds := 30000)' using v_url;
  return true;
end $$;
revoke all on function proj_mmd.wake_alert_emails() from public, anon, authenticated;

-- An alert must be raised even if its email cannot be.
create or replace function proj_mmd.trg_queue_alert_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.read_at is null and exists (
      select 1 from proj_mmd.team_roles tr where tr.user_id = new.user_id and tr.role <> 'viewer' and proj_mmd.alert_email_group(new.kind) = any(tr.email_alerts)
    ) and exists (select 1 from proj_mmd.alert_email_setup where key_hash is not null) then
      -- A new count replaces the old one if that has not gone yet.
      delete from proj_mmd.alert_emails where alert_id = new.id and sent_at is null and taken_at is null;
      insert into proj_mmd.alert_emails (user_id, alert_id, kind, n) values (new.user_id, new.id, new.kind, new.n);
      perform proj_mmd.wake_alert_emails();
    end if;
  exception when others then
    raise warning 'alert email not queued: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function proj_mmd.trg_queue_alert_email() from public, anon, authenticated;
drop trigger if exists queue_alert_email on proj_mmd.team_alerts;
create trigger queue_alert_email after insert or update of n, created_at on proj_mmd.team_alerts
  for each row execute function proj_mmd.trg_queue_alert_email();

-- ── What the website calls, with its key ──

create or replace function proj_mmd.check_alert_email_key(p_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_key is null or not exists (select 1 from proj_mmd.alert_email_setup where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')) then
    raise exception 'invalid key' using errcode = '28000';
  end if;
end $$;
revoke all on function proj_mmd.check_alert_email_key(text) from public, anon, authenticated;

-- One row for each person with something waiting. What was read in the CRM in
-- the meantime is left out, and so is anyone who has since lost their tick or
-- their role. Ten emails an hour is the most one person gets; the rest waits
-- and goes as one, so a flood of junk requests cannot fill an inbox.
create or replace function proj_mmd.take_alert_emails(p_key text) returns table (ids uuid[], email text, items jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  perform proj_mmd.check_alert_email_key(p_key);
  return query
  with due as (
    select e.id from proj_mmd.alert_emails e
     where e.sent_at is null and e.tries < 6 and e.created_at > now() - interval '1 day'
       and (e.taken_at is null or e.taken_at < now() - interval '4 minutes')
       and (e.kind = 'test' or (select count(distinct s.sent_at) from proj_mmd.alert_emails s
              where s.user_id = e.user_id and s.sent_at > now() - interval '1 hour') < 10)
       and not exists (select 1 from proj_mmd.team_alerts a where a.id = e.alert_id and a.read_at is not null)
       and exists (select 1 from proj_mmd.team_roles tr where tr.user_id = e.user_id and tr.role <> 'viewer'
                    and (e.kind = 'test' or proj_mmd.alert_email_group(e.kind) = any(tr.email_alerts)))
     order by e.created_at limit 200 for update skip locked
  ), took as (
    update proj_mmd.alert_emails e set taken_at = now(), tries = e.tries + 1 from due where e.id = due.id returning e.*
  ), by_kind as (
    -- Requests are one row each, so they add up. The rest already hold a count.
    select t.user_id, t.kind, array_agg(t.id) as ids, min(t.created_at) as first,
           case when t.kind in ('request', 'booking') then sum(t.n) else max(t.n) end::integer as n
      from took t group by t.user_id, t.kind
  )
  select (select array_agg(x) from by_kind b2, unnest(b2.ids) x where b2.user_id = b.user_id), u.email::text,
         jsonb_agg(jsonb_build_object('kind', b.kind, 'n', b.n) order by b.first, b.kind)
    from by_kind b join auth.users u on u.id = b.user_id
   where u.email is not null
   group by b.user_id, u.email;
end $$;

-- p_put_back is for when nothing could be tried at all, such as Microsoft refusing
-- the website. Those emails wait for the next look without using up a try.
create or replace function proj_mmd.note_alert_emails(p_key text, p_ids uuid[], p_error text default null, p_put_back boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform proj_mmd.check_alert_email_key(p_key);
  if p_error is null then
    update proj_mmd.alert_emails set sent_at = now() where id = any(p_ids) and sent_at is null;
    if found then update proj_mmd.alert_email_setup set last_sent_at = now(), last_error = null, last_error_at = null where true; end if;
  else
    update proj_mmd.alert_email_setup set last_error = left(p_error, 200), last_error_at = now() where true;
    if p_put_back then update proj_mmd.alert_emails set taken_at = null, tries = greatest(tries - 1, 0) where id = any(p_ids) and sent_at is null; end if;
  end if;
end $$;
revoke all on function proj_mmd.take_alert_emails(text), proj_mmd.note_alert_emails(text, uuid[], text, boolean) from public, authenticated;
grant execute on function proj_mmd.take_alert_emails(text), proj_mmd.note_alert_emails(text, uuid[], text, boolean) to anon;

-- ── What an administrator can press ──

create or replace function proj_mmd.make_alert_email_key() returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text := 'mmd_mail_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can make the sending key.'; end if;
  update proj_mmd.alert_email_setup set key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), key_made_at = now(), last_error = null, last_error_at = null where true;
  return v_key;
end $$;

create or replace function proj_mmd.stop_alert_emails() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can stop the emails.'; end if;
  update proj_mmd.alert_email_setup set key_hash = null, key_made_at = null, last_error = null, last_error_at = null where true;
  delete from proj_mmd.alert_emails where sent_at is null;
end $$;

-- To the person who pressed the button, and nobody else.
create or replace function proj_mmd.test_alert_email() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not proj_mmd.has_role('mmd', array['admin']) then raise exception 'Only an administrator can send a test.'; end if;
  if not exists (select 1 from proj_mmd.alert_email_setup where key_hash is not null) then raise exception 'Make the sending key first.'; end if;
  if (select count(*) from proj_mmd.alert_emails where kind = 'test' and created_at > now() - interval '1 hour') >= 5 then raise exception 'That is five tests in an hour. Try again later.'; end if;
  insert into proj_mmd.alert_emails (user_id, kind) values (auth.uid(), 'test');
  perform proj_mmd.wake_alert_emails();
end $$;
revoke all on function proj_mmd.make_alert_email_key(), proj_mmd.stop_alert_emails(), proj_mmd.test_alert_email() from public, anon;
grant execute on function proj_mmd.make_alert_email_key(), proj_mmd.stop_alert_emails(), proj_mmd.test_alert_email() to authenticated;

-- ── Tries again what did not go, every five minutes ──

create or replace function proj_mmd.run_alert_emails() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from proj_mmd.alert_emails where created_at < now() - interval '30 days';
  return proj_mmd.wake_alert_emails();
end $$;
revoke all on function proj_mmd.run_alert_emails() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  else
    raise notice 'pg_net is not available here, so nothing will tell the website to send.';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not available here. Schedule run_alert_emails another way.';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mmd_alert_emails';
  perform cron.schedule('mmd_alert_emails', '*/5 * * * *', $c$ select proj_mmd.run_alert_emails() $c$);
end $$;

-- ===== 20261230060000_training_list =====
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

-- ===== 20261230080000_systems_hub =====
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

-- ===== 20261230080100_systems_mmd_list =====
-- MMD's own list for the Systems page. Another agency runs its own version of this
-- file. What each one is for was worked out from how MMD works, so every row is
-- marked for someone at MMD to check. Running it twice changes nothing.
--
-- Needs 20261230080000_systems_hub.sql.

insert into proj_mmd.systems (id, name, url, purpose, does, tips, logo, picture, color, links, position, to_check) values
('5e000000-0000-4000-8000-000000000001', 'Carecenta', 'https://mmd.carecenta.com/',
 'The daily schedule, staff clock in and out, and client and employee records.',
 E'Build and change the weekly schedule\nSee who clocked in and out, and fix visits that need correcting\nKeep client records, authorizations and employee records\nPull reports such as the client list',
 E'Before billing, open Reports, then Schedule, then EVV Visits Requiring Correction',
 '/images/systems/carecenta-logo.webp', '/images/systems/carecenta-login.webp', '#c8141c',
 '[{"to": "5e000000-0000-4000-8000-000000000002", "way": "out", "what": "Visits with their clock in and clock out times"}, {"to": "5e000000-0000-4000-8000-000000000003", "way": "out", "what": "The client list, for the monthly Medicaid check"}]', 1, true),
('5e000000-0000-4000-8000-000000000002', 'HHAeXchange', 'https://app.hhaexchange.com/identity/account/login',
 'Takes the verified visits and sends the claims to Medicaid.',
 E'Check that every visit came over from Carecenta\nClear visits held in Prebilling Review\nSend the claims to New Jersey Medicaid',
 E'Set the client status filter to All, because discharged clients are hidden at first\nVisits that fail a check wait under Billing, then Prebilling Review',
 '/images/systems/hhaexchange-logo.webp', '/images/systems/hhaexchange-login.webp', '#c2570c',
 '[{"to": "5e000000-0000-4000-8000-000000000003", "way": "out", "what": "Claims for those visits"}]', 2, true),
('5e000000-0000-4000-8000-000000000003', 'NJMMIS', 'https://www.njmmis.com/login.aspx',
 'New Jersey Medicaid’s own site, to check that clients are covered and to bill.',
 E'Check every client’s Medicaid on the 1st of each month\nBill visits that do not go through HHAeXchange',
 E'Passwords expire every 90 days\nSign in at least once every 90 days, or the account is switched off\nEach person needs their own login',
 '/images/systems/njmmis-logo.webp', '/images/systems/njmmis-login.webp', '#0b6b35', '[]', 3, true)
on conflict (id) do nothing;
notify pgrst, 'reload schema';

-- REHEARSAL: tries the new pieces, then always fails on purpose so nothing is kept.
do $rehearsal$
declare r text := ''; v_admin uuid; v_emp uuid; v_sys uuid; v_doc uuid; v_n bigint; t text; v_miss text; v_open text; v_inq uuid := gen_random_uuid();
begin
  select user_id into v_admin from proj_mmd.team_roles where role = 'admin' order by user_id limit 1;
  select id into v_emp from proj_mmd.employees order by id limit 1;
  select string_agg(n.t||'.'||n.c, ', ') into v_miss from (values ('activity_log','actor_id'),('activity_log','created_at'),('activity_log','entity_id'),('activity_log','entity_type'),('alert_email_setup','key_made_at'),('alert_email_setup','last_error'),('alert_email_setup','last_error_at'),('alert_email_setup','last_sent_at'),('applicants','email'),('applicants','name'),('applicants','phone'),('applicants','source'),('applications','archive_reason'),('applications','closed_from'),('applications','contact_attempts'),('applications','created_at'),('applications','follow_up_on'),('applications','id'),('applications','job_post_id'),('applications','last_contact_at'),('applications','qualified'),('applications','ready'),('applications','score'),('applications','screening_answers'),('applications','stage'),('assignments','created_at'),('assignments','due_on'),('assignments','id'),('assignments','last_opened_at'),('assignments','open_count'),('assignments','sent_at'),('assignments','status'),('board_items','board_id'),('board_items','position'),('board_items','task_id'),('boards','archived'),('boards','id'),('boards','key'),('boards','name'),('boards','position'),('bookings','answered_at'),('bookings','created_at'),('bookings','id'),('bookings','requested_slot'),('bookings','status'),('contact_log','at'),('contact_log','by_user'),('contacts','id'),('contacts','last_seen_at'),('daily_reports','day'),('document_versions','document_id'),('document_versions','until_at'),('documents','description'),('documents','title'),('employees','application_id'),('employees','email'),('employees','employment'),('employees','full_name'),('employees','id'),('employees','job_title'),('employees','phone'),('employees','start_date'),('exclusion_checks','employee_id'),('exclusion_checks','id'),('exclusion_checks','month'),('exclusion_checks','source'),('exclusion_others','active'),('exclusion_others','full_name'),('exclusion_others','id'),('inquiries','answered_at'),('inquiries','attribution'),('inquiries','closed_from'),('inquiries','contact_attempts'),('inquiries','contact_id'),('inquiries','created_at'),('inquiries','cta'),('inquiries','email'),('inquiries','follow_up_on'),('inquiries','id'),('inquiries','last_contact_at'),('inquiries','message'),('inquiries','name'),('inquiries','owner_id'),('inquiries','phone'),('inquiries','service_interested'),('inquiries','source_page'),('inquiries','status'),('intake_keys','created_at'),('intake_keys','id'),('intake_keys','key_prefix'),('intake_keys','label'),('intake_keys','last_used_at'),('intake_keys','revoked_at'),('intake_keys','source'),('job_posts','description'),('job_posts','id'),('job_posts','location'),('job_posts','pay_max'),('job_posts','pay_min'),('job_posts','posted_at'),('job_posts','published'),('job_posts','slug'),('job_posts','status'),('job_posts','title'),('job_posts','updated_at'),('library_documents','id'),('library_documents','title'),('profiles','avatar_url'),('profiles','display_name'),('profiles','id'),('profiles','job_title'),('staff_licenses','employee_id'),('staff_licenses','kind'),('system_notes','archived_at'),('system_notes','created_at'),('system_notes','id'),('system_notes','system_id'),('systems','archived_at'),('systems','id'),('systems','name'),('systems','position'),('task_comments','author_id'),('task_comments','body'),('task_comments','created_at'),('task_comments','id'),('task_comments','task_id'),('tasks','completed_at'),('tasks','due_at'),('tasks','id'),('tasks','linked_id'),('tasks','linked_type'),('tasks','owner_id'),('tasks','position'),('tasks','stage'),('tasks','title'),('team_alerts','about'),('team_alerts','created_at'),('team_alerts','id'),('team_alerts','kind'),('team_alerts','n'),('team_alerts','read_at'),('team_invites','accepted_at'),('team_invites','created_at'),('team_invites','email'),('team_invites','id'),('team_invites','job_title'),('team_invites','revoked_at'),('team_invites','role'),('team_roles','areas_off'),('team_roles','email_alerts'),('team_roles','role'),('team_roles','user_id'),('training_types','id'),('training_types','name'),('trainings','completed_on'),('trainings','course'),('trainings','employee_id'),('trainings','expires_on'),('trainings','id'),('trainings','name'),('trainings','status'),('trainings','type_id'),('workflow_steps','id'),('workflow_steps','position'),('workflow_steps','workflow_id'),('workflows','active'),('workflows','id'),('workflows','kind'),('workflows','name'),('workflows','summary')) n(t,c)
    where not exists (select 1 from information_schema.columns k where k.table_schema='proj_mmd' and k.table_name=n.t and k.column_name=n.c);
  r := r || 'columns missing: ' || coalesce(v_miss, 'none');
  select string_agg(p.proname, ', ' order by p.proname) into v_open from pg_proc p where p.pronamespace='proj_mmd'::regnamespace and p.xmin::text = (txid_current() % 4294967296)::text and has_function_privilege('anon', p.oid, 'execute');
  r := r || ' | public can call: ' || coalesce(v_open, 'none');
  select string_agg(c.relname, ', ') into v_open from pg_class c where c.relnamespace='proj_mmd'::regnamespace and c.relkind='r' and c.relname = any('{library_documents,document_versions,daily_reports,contact_log,course_reminders,exclusion_checks,exclusion_others,site_events,site_visits,staff_licenses,system_notes,systems,team_alerts,training_types,alert_emails,alert_email_setup}') and (not c.relrowsecurity or has_table_privilege('anon', c.oid, 'select,insert,update,delete'));
  r := r || ' | tables open to the public: ' || coalesce(v_open, 'none');
  -- a visitor sends the website form, and a page view is counted
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  insert into proj_mmd.inquiries (id, name, email, message, source_page) values (v_inq, 'Rehearsal', 'rehearsal@example.com', 'Rehearsal', '/contact');
  perform proj_mmd.record_site_events('[]'::jsonb, '{}'::jsonb);
  -- an administrator uses each new part
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  foreach t in array array['inquiries','bookings','applications','applicants','employees','trainings','assignments','team_roles','cds_access','contacts','tasks','job_posts','activity_log','staff_licenses','training_types','contact_log','exclusion_checks','exclusion_others','library_documents','document_versions','daily_reports','team_alerts','systems','system_notes','alert_email_setup'] loop
    execute format('select count(*) from proj_mmd.%I', t) into v_n; r := r || ' | ' || t || ' ' || v_n;
  end loop;
  insert into proj_mmd.staff_licenses (employee_id, kind, expires_on) values (v_emp, 'cpr', current_date + 20);
  delete from proj_mmd.staff_licenses where employee_id = v_emp and kind = 'cpr'; get diagnostics v_n = row_count; r := r || ' | license removed ' || v_n;
  insert into proj_mmd.trainings (employee_id, name, status) values (v_emp, 'Rehearsal', 'assigned');
  delete from proj_mmd.trainings where employee_id = v_emp and name = 'Rehearsal'; get diagnostics v_n = row_count; r := r || ' | training removed ' || v_n;
  insert into proj_mmd.training_types (name, category) values ('Rehearsal', 'Job skills');
  insert into proj_mmd.library_documents (title, kind, body) values ('Rehearsal', 'procedure', 'One') returning id into v_doc;
  update proj_mmd.library_documents set body = 'Two' where id = v_doc;
  select id into v_sys from proj_mmd.systems order by position limit 1;
  insert into proj_mmd.system_notes (system_id, body) values (v_sys, 'Rehearsal');
  insert into proj_mmd.daily_reports (day, done) values ((now() at time zone 'America/New_York')::date, 'Rehearsal');
  insert into proj_mmd.contact_log (inquiry_id, how, outcome) values (v_inq, 'call', 'no_answer');
  update proj_mmd.inquiries set status = 'contacted' where id = v_inq; get diagnostics v_n = row_count; r := r || ' | request changed ' || v_n;
  update proj_mmd.employees set drives = false where id = v_emp; get diagnostics v_n = row_count; r := r || ' | staff changed ' || v_n;
  perform proj_mmd.make_alert_email_key(); perform proj_mmd.stop_alert_emails();
  perform proj_mmd.site_report(current_date - 7, current_date); perform proj_mmd.site_live(); perform * from proj_mmd.license_due(current_date); perform * from proj_mmd.course_due(current_date);
  perform set_config('role', 'postgres', true);
  r := r || ' | alerts for the test request ' || (select count(*) from proj_mmd.team_alerts) || ', log lines ' || (select count(*) from proj_mmd.activity_log where created_at > now() - interval '1 second');
  r := r || ' | checks: requests ' || proj_mmd.run_request_check() || ', licenses ' || proj_mmd.run_license_check() || ', courses ' || proj_mmd.run_course_check() || ', follow ups ' || proj_mmd.run_follow_up_check() || ', exclusions ' || proj_mmd.run_exclusion_check() || ', emails ' || proj_mmd.run_alert_emails();
  r := r || ' | alerts after checks ' || (select string_agg(kind||' '||n, ', ') from (select kind, count(*) n from proj_mmd.team_alerts group by kind) x);
  r := r || ' | timed: ' || (select string_agg(jobname, ', ') from cron.job where jobname in ('mmd_site_visits_purge','mmd_request_check','mmd_license_check','mmd_course_check','mmd_follow_up_check','mmd_exclusion_check','mmd_alert_emails'));
  raise exception 'REHEARSAL DONE, NOTHING KEPT: %', r;
end $rehearsal$;
rollback;
