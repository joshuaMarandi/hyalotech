-- 0003 Geography: regions, districts, wards, villages
-- Read by every signed-in user (reference data). Written by admins only.

create table public.regions (
  id         smallint generated always as identity primary key,
  code       text not null unique,
  name       text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.districts (
  id         integer generated always as identity primary key,
  region_id  smallint not null references public.regions (id),
  name       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (region_id, name)
);

create table public.wards (
  id          integer generated always as identity primary key,
  district_id integer not null references public.districts (id),
  name        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (district_id, name)
);

create table public.villages (
  id         integer generated always as identity primary key,
  ward_id    integer not null references public.wards (id),
  name       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ward_id, name)
);

create index districts_region_id_idx on public.districts (region_id);
create index wards_district_id_idx on public.wards (district_id);
create index villages_ward_id_idx on public.villages (ward_id);

do $$
declare t text;
begin
  foreach t in array array['regions', 'districts', 'wards', 'villages'] loop
    execute format(
      'create trigger %1$s_set_updated_at before update on public.%1$s
         for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%s enable row level security', t);
    execute format(
      'create policy %1$s_select_authenticated on public.%1$s
         for select to authenticated using (true)', t);
    execute format(
      'create policy %1$s_write_admin on public.%1$s
         for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end
$$;

-- Region of a profile (used by field officers and scoped permissions later).
alter table public.profiles
  add column region_id smallint references public.regions (id);

grant update (region_id) on public.profiles to authenticated;
