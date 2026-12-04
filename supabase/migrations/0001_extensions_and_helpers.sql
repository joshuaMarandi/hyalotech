-- 0001 Extensions and shared helper functions
-- Applies to: self-hosted Supabase (Postgres 15+)

create extension if not exists pgcrypto;
create extension if not exists citext;

-- PostGIS is optional. If the server does not provide it, farm boundaries are
-- stored as GeoJSON and distances are computed in SQL (see docs/decisions.md D-004).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'postgis') then
    execute 'create extension if not exists postgis with schema extensions';
  else
    raise notice 'PostGIS not available: GeoJSON fallback will be used';
  end if;
end
$$;

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Fills created_by from the authenticated user when not supplied.
create or replace function public.set_created_by()
returns trigger
language plpgsql
as $$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;
