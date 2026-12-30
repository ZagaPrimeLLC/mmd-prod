-- Website analytics. Anonymous counts of visits to the public site, for the
-- Website analytics pages in the CRM. Holds no name, internet address or cookie,
-- nothing typed into a form, and no link between a visit and a request or
-- application. src/lib/analytics/events.ts lists what may be counted.
--
-- Safe to run twice. The unreleased redesign has an older design under the names
-- web_*; nothing here touches those.

begin;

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

commit;
notify pgrst, 'reload schema';
