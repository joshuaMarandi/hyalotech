-- Live boundary walks (docs/decisions.md D-043).
--
-- While a field officer walks a farm boundary (web or Android), the phone
-- can share the line walked so far and its current position, so a
-- supervisor can follow the walk from the office. This is off until a
-- Super Admin switches 'system.live_walks' on.
--
-- Privacy: only the walk in progress is kept. A row is removed when the
-- officer finishes or cancels the walk, when they start another, and any
-- row not updated for 12 hours is purged. Position pings are not audited.

insert into public.app_settings (key, value)
values ('system.live_walks', '{"enabled": false}'::jsonb)
on conflict (key) do nothing;

create or replace function public.live_walks_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (value ->> 'enabled')::boolean from public.app_settings where key = 'system.live_walks'), false);
$$;

revoke all on function public.live_walks_enabled() from public;
grant execute on function public.live_walks_enabled() to authenticated;

create table public.live_walks (
  id          uuid primary key,
  officer_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  farmer_id   uuid references public.farmers (id) on delete set null,
  points      jsonb not null default '[]'::jsonb
              check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) <= 3000),
  lat         double precision check (lat is null or lat between -90 and 90),
  lng         double precision check (lng is null or lng between -180 and 180),
  accuracy_m  integer check (accuracy_m is null or accuracy_m >= 0),
  status      text not null default 'walking' check (status in ('walking', 'paused')),
  started_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index live_walks_officer_idx on public.live_walks (officer_id);
create index live_walks_updated_idx on public.live_walks (updated_at);

alter table public.live_walks enable row level security;

-- An officer sees their own walk. Watchers need the farm map: 'all' sees
-- every walk, 'region' sees walks by officers of their region. Field
-- officers ('assigned' on the farm map) see only their own.
create policy live_walks_select on public.live_walks for select to authenticated
  using (
    officer_id = auth.uid()
    or (
      public.live_walks_enabled()
      and updated_at > now() - interval '12 hours'
      and (
        public.permission_scope('farm_map', 'view') = 'all'
        or (
          public.permission_scope('farm_map', 'view') = 'region'
          and exists (
            select 1 from public.profiles p
            where p.id = live_walks.officer_id and p.region_id = public.current_region_id()
          )
        )
      )
    )
  );

-- No direct writes: phones go through live_walk_push and live_walk_end.

-- Shares the walk in progress. Returns false (and stores nothing) while
-- live walks are switched off, so the phone can stop sending.
create or replace function public.live_walk_push(
  p_id uuid,
  p_points jsonb,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy integer default null,
  p_status text default 'walking',
  p_farmer_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not (public.has_permission('farms', 'create') or public.has_permission('farms', 'edit')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not public.live_walks_enabled() then
    delete from public.live_walks where officer_id = auth.uid();
    return false;
  end if;
  if p_id is null or p_points is null or jsonb_typeof(p_points) <> 'array' then
    raise exception 'invalid walk' using errcode = '22023';
  end if;

  -- One walk per officer, and nothing stale for anyone.
  delete from public.live_walks
  where (officer_id = auth.uid() and id <> p_id) or updated_at < now() - interval '12 hours';

  insert into public.live_walks as w (id, officer_id, farmer_id, points, lat, lng, accuracy_m, status, updated_at)
  values (
    p_id, auth.uid(),
    (select f.id from public.farmers f where f.id = p_farmer_id),
    p_points, p_lat, p_lng, p_accuracy, coalesce(p_status, 'walking'), now()
  )
  on conflict (id) do update
    set farmer_id = excluded.farmer_id,
        points = excluded.points,
        lat = excluded.lat,
        lng = excluded.lng,
        accuracy_m = excluded.accuracy_m,
        status = excluded.status,
        updated_at = now()
    where w.officer_id = auth.uid();
  return true;
end;
$$;

-- Removes the officer's walk when they finish or cancel it.
create or replace function public.live_walk_end(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.live_walks where id = p_id and officer_id = auth.uid();
$$;

revoke all on function public.live_walk_push(uuid, jsonb, double precision, double precision, integer, text, uuid) from public;
revoke all on function public.live_walk_end(uuid) from public;
grant execute on function public.live_walk_push(uuid, jsonb, double precision, double precision, integer, text, uuid) to authenticated;
grant execute on function public.live_walk_end(uuid) to authenticated;
grant select on public.live_walks to authenticated;

-- Name of an officer who has a walk in progress, for watchers who may not
-- read user profiles (an agronomist, for example).
create or replace function public.live_walk_officer_name(p_officer uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(p.full_name, ''), p.email::text)
  from public.profiles p
  where p.id = p_officer
    and public.has_permission('farm_map', 'view')
    and exists (select 1 from public.live_walks w where w.officer_id = p_officer);
$$;

revoke all on function public.live_walk_officer_name(uuid) from public;
grant execute on function public.live_walk_officer_name(uuid) to authenticated;

-- Walks with the officer's and farmer's names, for the office view.
-- security_invoker keeps the table's and the farmers' RLS.
create view public.live_walks_list with (security_invoker = true) as
select
  w.id, w.officer_id, public.live_walk_officer_name(w.officer_id) as officer_name,
  w.farmer_id, f.full_name as farmer_name, f.farmer_code,
  w.points, w.lat, w.lng, w.accuracy_m, w.status, w.started_at, w.updated_at
from public.live_walks w
left join public.farmers f on f.id = w.farmer_id;

grant select on public.live_walks_list to authenticated;
