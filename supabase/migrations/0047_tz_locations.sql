-- Tanzanian locations come from the Tanzania Locations API by NOTE TZ
-- (https://tzlocations.note.co.tz): regions, districts, wards and streets
-- (mtaa, village or shehia), with post codes. Every location picker reads
-- the API; nothing is typed in or invented here.
--
-- The app's own regions, districts, wards and villages tables stay, because
-- records, permissions (a field officer's region), filters and reports link
-- to them. When a place is picked, the server checks it against the API and
-- link_tz_location() finds or adds the matching rows, identified by the
-- API's url (names repeat across Tanzania). Rows that already existed are
-- linked by name under the same parent the first time they are picked, so
-- old records keep their place. A street typed by hand (not listed in the
-- API) is kept under its ward with no url.

alter table public.regions   add column api_url text unique check (api_url is null or api_url ~ '^/regions/[a-z0-9-]+$'),
                             add column post_code text check (post_code is null or post_code ~ '^[0-9]{1,6}$');
alter table public.districts add column api_url text unique check (api_url is null or api_url ~ '^/regions/[a-z0-9-]+/districts/[a-z0-9-]+$'),
                             add column post_code text check (post_code is null or post_code ~ '^[0-9]{1,6}$');
alter table public.wards     add column api_url text unique check (api_url is null or api_url ~ '^/regions/[a-z0-9-]+/districts/[a-z0-9-]+/wards/[a-z0-9-]+$'),
                             add column post_code text check (post_code is null or post_code ~ '^[0-9]{1,6}$');
alter table public.villages  add column api_url text unique
                               check (api_url is null or api_url ~ '^/regions/[a-z0-9-]+/districts/[a-z0-9-]+/wards/[a-z0-9-]+/streets/[a-z0-9-]+$');

------------------------------------------------------------------------------
-- p_chain: the levels from the region down, as the server read them from the
-- API: [{"level":"region","url":"/regions/mbeya","name":"Mbeya","post_code":"53"}, ...].
-- A last {"level":"street","name":"..."} without url is a street typed by hand.
-- Returns {"region_id":..,"district_id":..,"ward_id":..,"village_id":..}.
-- Only the web server calls this (service role), after checking the API.
------------------------------------------------------------------------------
create or replace function public.link_tz_location(p_chain jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_level text;
  v_url text;
  v_name text;
  v_post text;
  v_region smallint;
  v_district integer;
  v_ward integer;
  v_village integer;
  v_expect text[] := array['region', 'district', 'ward', 'street'];
  i integer := 0;
begin
  if jsonb_typeof(p_chain) <> 'array' or jsonb_array_length(p_chain) not between 1 and 4 then
    raise exception 'chain must list 1 to 4 levels' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_chain) loop
    i := i + 1;
    v_level := item ->> 'level';
    v_url := nullif(item ->> 'url', '');
    v_name := trim(item ->> 'name');
    v_post := nullif(item ->> 'post_code', '');
    if v_level is distinct from v_expect[i] then
      raise exception 'level % must be %', i, v_expect[i] using errcode = '22023';
    end if;
    if v_name is null or length(v_name) not between 1 and 120 then
      raise exception 'a % needs a name', v_level using errcode = '22023';
    end if;
    if v_url is null and v_level <> 'street' then
      raise exception 'a % needs its url', v_level using errcode = '22023';
    end if;

    if v_level = 'region' then
      select id into v_region from public.regions where api_url = v_url;
      if v_region is null then
        select id into v_region from public.regions where api_url is null and lower(name) = lower(v_name);
        if v_region is not null then
          update public.regions set api_url = v_url, post_code = coalesce(v_post, post_code), name = v_name where id = v_region;
        else
          insert into public.regions (code, name, api_url, post_code)
          values (substr(v_url, 10), v_name, v_url, v_post) returning id into v_region;
        end if;
      end if;

    elsif v_level = 'district' then
      select id into v_district from public.districts where api_url = v_url;
      if v_district is null then
        select id into v_district from public.districts where api_url is null and region_id = v_region and lower(name) = lower(v_name);
        if v_district is not null then
          update public.districts set api_url = v_url, post_code = coalesce(v_post, post_code), name = v_name where id = v_district;
        else
          insert into public.districts (region_id, name, api_url, post_code)
          values (v_region, v_name, v_url, v_post)
          on conflict (region_id, name) do update set api_url = coalesce(public.districts.api_url, excluded.api_url)
          returning id into v_district;
        end if;
      end if;

    elsif v_level = 'ward' then
      select id into v_ward from public.wards where api_url = v_url;
      if v_ward is null then
        select id into v_ward from public.wards where api_url is null and district_id = v_district and lower(name) = lower(v_name);
        if v_ward is not null then
          update public.wards set api_url = v_url, post_code = coalesce(v_post, post_code), name = v_name where id = v_ward;
        else
          insert into public.wards (district_id, name, api_url, post_code)
          values (v_district, v_name, v_url, v_post)
          on conflict (district_id, name) do update set api_url = coalesce(public.wards.api_url, excluded.api_url)
          returning id into v_ward;
        end if;
      end if;

    else
      if v_url is not null then
        select id into v_village from public.villages where api_url = v_url;
      end if;
      if v_village is null then
        select id into v_village from public.villages where ward_id = v_ward and lower(name) = lower(v_name)
          and (api_url is null or v_url is null) order by api_url nulls last limit 1;
        if v_village is not null then
          if v_url is not null then update public.villages set api_url = v_url, name = v_name where id = v_village; end if;
        else
          insert into public.villages (ward_id, name, api_url)
          values (v_ward, v_name, v_url)
          on conflict (ward_id, name) do update set api_url = coalesce(public.villages.api_url, excluded.api_url)
          returning id into v_village;
        end if;
      end if;
    end if;
  end loop;

  return jsonb_build_object('region_id', v_region, 'district_id', v_district, 'ward_id', v_ward, 'village_id', v_village);
end;
$$;

revoke all on function public.link_tz_location(jsonb) from public, anon, authenticated;
grant execute on function public.link_tz_location(jsonb) to service_role;
