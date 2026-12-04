-- 0007 People and land: crops, field officers, assignments, farmers, farms, photos
-- Farmer, Farm IDs come from sequences in BEFORE INSERT triggers. Clients never
-- choose them; offline devices send client_uuid (unique) as idempotency key.

------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------
create or replace function public.safe_uuid(p text)
returns uuid
language plpgsql
immutable
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

-- Area in hectares of a GeoJSON Polygon on the WGS84 sphere (same method as
-- turf.js area), so it works without PostGIS.
create or replace function public.geojson_area_ha(p_geom jsonb)
returns numeric
language plpgsql
immutable
as $$
declare
  r constant double precision := 6378137;
  ring jsonb;
  ring_idx integer := 0;
  n integer;
  i integer;
  lo jsonb; mi jsonb; up jsonb;
  total double precision;
  area double precision := 0;
begin
  if p_geom is null or p_geom ->> 'type' <> 'Polygon' then
    return null;
  end if;
  for ring in select * from jsonb_array_elements(p_geom -> 'coordinates') loop
    n := jsonb_array_length(ring);
    total := 0;
    if n > 2 then
      for i in 0 .. n - 1 loop
        if i = n - 2 then
          lo := ring -> (n - 2); mi := ring -> (n - 1); up := ring -> 0;
        elsif i = n - 1 then
          lo := ring -> (n - 1); mi := ring -> 0; up := ring -> 1;
        else
          lo := ring -> i; mi := ring -> (i + 1); up := ring -> (i + 2);
        end if;
        total := total + (radians((up ->> 0)::double precision) - radians((lo ->> 0)::double precision))
                         * sin(radians((mi ->> 1)::double precision));
      end loop;
      total := abs(total * r * r / 2);
    end if;
    area := area + case when ring_idx = 0 then total else -total end;
    ring_idx := ring_idx + 1;
  end loop;
  return round((area / 10000)::numeric, 4);
end;
$$;

-- Fills region/district/ward from the lowest level given and rejects
-- mismatched levels. Used by farmers and farm_plots (same column names).
create or replace function public.derive_location()
returns trigger
language plpgsql
as $$
declare
  v_ward integer;
  v_district integer;
  v_region smallint;
begin
  if new.village_id is not null then
    select ward_id into v_ward from public.villages where id = new.village_id;
    if new.ward_id is not null and new.ward_id <> v_ward then
      raise exception 'Village does not belong to the selected ward' using errcode = '23514';
    end if;
    new.ward_id := v_ward;
  end if;
  if new.ward_id is not null then
    select district_id into v_district from public.wards where id = new.ward_id;
    if new.district_id is not null and new.district_id <> v_district then
      raise exception 'Ward does not belong to the selected district' using errcode = '23514';
    end if;
    new.district_id := v_district;
  end if;
  if new.district_id is not null then
    select region_id into v_region from public.districts where id = new.district_id;
    if new.region_id is not null and new.region_id <> v_region then
      raise exception 'District does not belong to the selected region' using errcode = '23514';
    end if;
    new.region_id := v_region;
  end if;
  return new;
end;
$$;

------------------------------------------------------------------------------
-- Crops (reference data)
------------------------------------------------------------------------------
create table public.crops (
  code       text primary key check (code ~ '^[a-z_]+$'),
  name_en    text not null,
  name_sw    text not null,
  is_active  boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger crops_set_updated_at before update on public.crops
  for each row execute function public.set_updated_at();

insert into public.crops (code, name_en, name_sw, sort_order) values
  ('maize', 'Maize', 'Mahindi', 1),
  ('rice', 'Rice', 'Mpunga', 2),
  ('beans', 'Beans', 'Maharage', 3),
  ('tomato', 'Tomato', 'Nyanya', 4),
  ('onion', 'Onion', 'Vitunguu', 5),
  ('sunflower', 'Sunflower', 'Alizeti', 6),
  ('cassava', 'Cassava', 'Muhogo', 7),
  ('sorghum', 'Sorghum', 'Mtama', 8),
  ('groundnut', 'Groundnut', 'Karanga', 9),
  ('irish_potato', 'Irish potato', 'Viazi mviringo', 10),
  ('sweet_potato', 'Sweet potato', 'Viazi vitamu', 11),
  ('sesame', 'Sesame', 'Ufuta', 12),
  ('cotton', 'Cotton', 'Pamba', 13),
  ('coffee', 'Coffee', 'Kahawa', 14),
  ('cashew', 'Cashew', 'Korosho', 15),
  ('banana', 'Banana', 'Ndizi', 16),
  ('avocado', 'Avocado', 'Parachichi', 17),
  ('cabbage', 'Cabbage', 'Kabichi', 18);

alter table public.crops enable row level security;
create policy crops_select_authenticated on public.crops for select to authenticated using (true);
create policy crops_write_settings on public.crops for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));

------------------------------------------------------------------------------
-- Field officers and assignments
------------------------------------------------------------------------------
create table public.field_officers (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null unique references public.profiles (id) on delete cascade,
  employee_no text unique,
  region_id   smallint references public.regions (id),
  district_id integer references public.districts (id),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id)
);

create index field_officers_region_idx on public.field_officers (region_id);

create table public.officer_assignments (
  id          uuid primary key default gen_random_uuid(),
  officer_id  uuid not null references public.field_officers (id) on delete cascade,
  farmer_id   uuid not null, -- FK added after farmers exists
  starts_on   date not null default current_date,
  ends_on     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id),
  check (ends_on is null or ends_on >= starts_on)
);

-- One open assignment per officer and farmer.
create unique index officer_assignments_open_uniq on public.officer_assignments (officer_id, farmer_id) where ends_on is null;
create index officer_assignments_farmer_idx on public.officer_assignments (farmer_id);

create or replace function public.current_officer_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select fo.id from public.field_officers fo
  where fo.profile_id = auth.uid() and fo.is_active;
$$;

-- A field_officers row follows the profile's role.
create or replace function public.sync_field_officer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_officer boolean;
begin
  select key = 'field_officer' into v_is_officer from public.roles where id = new.role_id;
  if v_is_officer then
    insert into public.field_officers (profile_id, region_id, is_active)
    values (new.id, new.region_id, new.is_active and new.deleted_at is null)
    on conflict (profile_id) do update
      set is_active = excluded.is_active,
          region_id = coalesce(public.field_officers.region_id, excluded.region_id);
  else
    update public.field_officers set is_active = false where profile_id = new.id and is_active;
  end if;
  return new;
end;
$$;

create trigger profiles_sync_field_officer
  after insert or update of role_id, is_active, deleted_at on public.profiles
  for each row execute function public.sync_field_officer();

------------------------------------------------------------------------------
-- Farmers
------------------------------------------------------------------------------
create sequence public.farmer_code_seq;

create table public.farmers (
  id          uuid primary key default gen_random_uuid(),
  farmer_code text not null unique,
  client_uuid uuid unique,
  profile_id  uuid unique references public.profiles (id) on delete set null,
  full_name   text not null check (length(trim(full_name)) between 2 and 120),
  gender      text check (gender in ('female', 'male')),
  birth_year  smallint check (birth_year between 1900 and 2100),
  phone       text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  region_id   smallint references public.regions (id),
  district_id integer references public.districts (id),
  ward_id     integer references public.wards (id),
  village_id  integer references public.villages (id),
  crops       text[] not null default '{}',
  language    text not null default 'sw' check (language in ('en', 'sw')),
  photo_path  text,
  status      text not null default 'active' check (status in ('active', 'inactive')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id),
  deleted_at  timestamptz
);

create index farmers_region_idx on public.farmers (region_id) where deleted_at is null;
create index farmers_district_idx on public.farmers (district_id);
create index farmers_crops_idx on public.farmers using gin (crops);
create index farmers_name_idx on public.farmers (lower(full_name));
create index farmers_created_at_idx on public.farmers (created_at desc);

alter table public.officer_assignments
  add constraint officer_assignments_farmer_fk foreign key (farmer_id) references public.farmers (id) on delete cascade;

create or replace function public.farmers_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scope text;
begin
  if tg_op = 'INSERT' then
    new.farmer_code := 'HF-F-' || lpad(nextval('public.farmer_code_seq')::text, 6, '0');
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    if new.farmer_code <> old.farmer_code or new.client_uuid is distinct from old.client_uuid then
      raise exception 'Farmer ID and client reference cannot be changed' using errcode = '42501';
    end if;
    -- Soft delete and restore need the delete permission.
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
       and not public.has_permission('farmers', 'delete') then
      raise exception 'Not allowed to delete farmers' using errcode = '42501';
    end if;
    -- Linking a login account is limited to region- or company-wide editors.
    if new.profile_id is distinct from old.profile_id and auth.uid() is not null then
      v_scope := public.permission_scope('farmers', 'edit');
      if v_scope is null or v_scope not in ('region', 'all') then
        raise exception 'Not allowed to change the linked account' using errcode = '42501';
      end if;
    end if;
  end if;

  if exists (select 1 from unnest(new.crops) c where c not in (select code from public.crops)) then
    raise exception 'Unknown crop in crops list' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger farmers_before_write before insert or update on public.farmers
  for each row execute function public.farmers_before_write();
create trigger farmers_derive_location before insert or update of region_id, district_id, ward_id, village_id on public.farmers
  for each row execute function public.derive_location();
create trigger farmers_set_updated_at before update on public.farmers
  for each row execute function public.set_updated_at();

-- A farmer registered by a field officer is assigned to that officer.
create or replace function public.farmers_auto_assign()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_officer uuid := public.current_officer_id();
begin
  if v_officer is not null then
    insert into public.officer_assignments (officer_id, farmer_id, created_by)
    values (v_officer, new.id, auth.uid())
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger farmers_auto_assign after insert on public.farmers
  for each row execute function public.farmers_auto_assign();

------------------------------------------------------------------------------
-- Scope evaluation for farmer-linked data
------------------------------------------------------------------------------
-- 'own'      the farmer record linked to the signed-in user
-- 'assigned' farmers with an open assignment to the signed-in field officer
--            (or created by them and not yet assigned to anyone)
-- 'region'   farmers in the user's region
-- 'all'      everything
create or replace function public.scope_allows_farmer(
  p_scope text, p_farmer_id uuid, p_region_id smallint, p_profile_id uuid, p_created_by uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_scope
    when 'all' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'assigned' then exists (
      select 1 from public.officer_assignments oa
      join public.field_officers fo on fo.id = oa.officer_id
      where fo.profile_id = auth.uid() and fo.is_active
        and oa.farmer_id = p_farmer_id
        and oa.starts_on <= current_date
        and (oa.ends_on is null or oa.ends_on >= current_date))
      -- The creator keeps access until the farmer is assigned to anyone. This
      -- also lets INSERT ... RETURNING pass before the auto-assignment exists.
      or (p_created_by = auth.uid() and not exists (
            select 1 from public.officer_assignments oa2 where oa2.farmer_id = p_farmer_id))
    when 'own' then p_profile_id is not null and p_profile_id = auth.uid()
    else false
  end;
$$;

create or replace function public.can_access_farmer(p_farmer_id uuid, p_action text, p_module text default 'farmers')
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.scope_allows_farmer(public.permission_scope(p_module, p_action), f.id, f.region_id, f.profile_id, f.created_by)
    from public.farmers f
    where f.id = p_farmer_id and f.deleted_at is null
  ), false);
$$;

-- New rows: 'assigned' may create (the officer gets the assignment), 'region'
-- only inside the user's region, 'own' only the user's own farmer record.
create or replace function public.farmer_insert_allowed(p_region_id smallint, p_profile_id uuid)
returns boolean
language sql
stable
as $$
  select case public.permission_scope('farmers', 'create')
    when 'all' then true
    when 'assigned' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'own' then p_profile_id = auth.uid()
    else false
  end;
$$;

alter table public.farmers enable row level security;

create policy farmers_select on public.farmers for select to authenticated
  using (
    (deleted_at is null and public.scope_allows_farmer(public.permission_scope('farmers', 'view'), id, region_id, profile_id, created_by))
    or (deleted_at is not null and public.permission_scope('farmers', 'delete') = 'all')
  );

create policy farmers_insert on public.farmers for insert to authenticated
  with check (public.farmer_insert_allowed(region_id, profile_id));

create policy farmers_update on public.farmers for update to authenticated
  using (
    public.scope_allows_farmer(public.permission_scope('farmers', 'edit'), id, region_id, profile_id, created_by)
    or public.scope_allows_farmer(public.permission_scope('farmers', 'delete'), id, region_id, profile_id, created_by)
  )
  with check (
    public.scope_allows_farmer(public.permission_scope('farmers', 'edit'), id, region_id, profile_id, created_by)
    or public.scope_allows_farmer(public.permission_scope('farmers', 'delete'), id, region_id, profile_id, created_by)
  );
-- No DELETE policy: farmers are archived (deleted_at), never removed through the API.

------------------------------------------------------------------------------
-- Field officer and assignment policies (need farmers to exist)
------------------------------------------------------------------------------
alter table public.field_officers enable row level security;
alter table public.officer_assignments enable row level security;

create policy field_officers_select on public.field_officers for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('field_officers', 'view'));
create policy field_officers_insert on public.field_officers for insert to authenticated
  with check (public.has_permission('field_officers', 'create'));
create policy field_officers_update on public.field_officers for update to authenticated
  using (public.has_permission('field_officers', 'edit')) with check (public.has_permission('field_officers', 'edit'));

create policy officer_assignments_select on public.officer_assignments for select to authenticated
  using (officer_id = public.current_officer_id() or public.has_permission('field_officers', 'view'));
create policy officer_assignments_insert on public.officer_assignments for insert to authenticated
  with check (public.has_permission('field_officers', 'edit'));
create policy officer_assignments_update on public.officer_assignments for update to authenticated
  using (public.has_permission('field_officers', 'edit')) with check (public.has_permission('field_officers', 'edit'));
create policy officer_assignments_delete on public.officer_assignments for delete to authenticated
  using (public.has_permission('field_officers', 'edit'));

------------------------------------------------------------------------------
-- Farms / plots
------------------------------------------------------------------------------
create sequence public.farm_code_seq;

create table public.farm_plots (
  id               uuid primary key default gen_random_uuid(),
  farm_code        text not null unique,
  client_uuid      uuid unique,
  farmer_id        uuid not null references public.farmers (id),
  name             text check (name is null or length(name) <= 120),
  crop             text references public.crops (code),
  size_ha          numeric(10, 4) not null check (size_ha > 0 and size_ha < 100000),
  lat              numeric(9, 6) check (lat between -12.5 and -0.5),
  lng              numeric(9, 6) check (lng between 29 and 41),
  gps_accuracy_m   numeric(7, 2),
  boundary         jsonb check (boundary is null or boundary ->> 'type' = 'Polygon'),
  boundary_area_ha numeric(12, 4),
  ownership        text not null default 'owned'
                   check (ownership in ('owned', 'leased', 'family', 'communal', 'other')),
  ownership_notes  text check (ownership_notes is null or length(ownership_notes) <= 500),
  region_id        smallint references public.regions (id),
  district_id      integer references public.districts (id),
  ward_id          integer references public.wards (id),
  village_id       integer references public.villages (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references auth.users (id),
  deleted_at       timestamptz
);

create index farm_plots_farmer_idx on public.farm_plots (farmer_id);
create index farm_plots_region_idx on public.farm_plots (region_id) where deleted_at is null;
create index farm_plots_crop_idx on public.farm_plots (crop);

create or replace function public.farm_plots_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.farmers;
begin
  if tg_op = 'INSERT' then
    new.farm_code := 'HF-P-' || lpad(nextval('public.farm_code_seq')::text, 6, '0');
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    if new.farm_code <> old.farm_code or new.client_uuid is distinct from old.client_uuid then
      raise exception 'Farm ID and client reference cannot be changed' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
       and not public.has_permission('farms', 'delete') then
      raise exception 'Not allowed to delete farms' using errcode = '42501';
    end if;
  end if;

  -- Location defaults to the farmer's location.
  if new.region_id is null and new.district_id is null and new.ward_id is null and new.village_id is null then
    select * into f from public.farmers where id = new.farmer_id;
    new.region_id := f.region_id;
    new.district_id := f.district_id;
    new.ward_id := f.ward_id;
    new.village_id := f.village_id;
  end if;

  new.boundary_area_ha := public.geojson_area_ha(new.boundary);
  return new;
end;
$$;

create trigger farm_plots_before_write before insert or update on public.farm_plots
  for each row execute function public.farm_plots_before_write();
create trigger farm_plots_derive_location before insert or update of region_id, district_id, ward_id, village_id on public.farm_plots
  for each row execute function public.derive_location();
create trigger farm_plots_set_updated_at before update on public.farm_plots
  for each row execute function public.set_updated_at();

alter table public.farm_plots enable row level security;

create policy farm_plots_select on public.farm_plots for select to authenticated
  using (
    (deleted_at is null and public.can_access_farmer(farmer_id, 'view', 'farms'))
    or (deleted_at is not null and public.permission_scope('farms', 'delete') = 'all')
  );
create policy farm_plots_insert on public.farm_plots for insert to authenticated
  with check (public.can_access_farmer(farmer_id, 'create', 'farms'));
create policy farm_plots_update on public.farm_plots for update to authenticated
  using (public.can_access_farmer(farmer_id, 'edit', 'farms') or public.can_access_farmer(farmer_id, 'delete', 'farms'))
  with check (public.can_access_farmer(farmer_id, 'edit', 'farms') or public.can_access_farmer(farmer_id, 'delete', 'farms'));

------------------------------------------------------------------------------
-- Farm photos
------------------------------------------------------------------------------
create table public.farm_photos (
  id           uuid primary key default gen_random_uuid(),
  client_uuid  uuid unique,
  farm_id      uuid not null references public.farm_plots (id) on delete cascade,
  storage_path text not null unique,
  caption      text check (caption is null or length(caption) <= 200),
  lat          numeric(9, 6),
  lng          numeric(9, 6),
  taken_at     timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);

create index farm_photos_farm_idx on public.farm_photos (farm_id);

create trigger farm_photos_set_updated_at before update on public.farm_photos
  for each row execute function public.set_updated_at();

create or replace function public.can_access_farm(p_farm_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(fp.farmer_id, p_action, 'farms')
    from public.farm_plots fp where fp.id = p_farm_id and fp.deleted_at is null
  ), false);
$$;

alter table public.farm_photos enable row level security;

create policy farm_photos_select on public.farm_photos for select to authenticated
  using (public.can_access_farm(farm_id, 'view'));
create policy farm_photos_insert on public.farm_photos for insert to authenticated
  with check (public.can_access_farm(farm_id, 'edit') or public.can_access_farm(farm_id, 'create'));
create policy farm_photos_delete on public.farm_photos for delete to authenticated
  using (public.can_access_farm(farm_id, 'edit'));

------------------------------------------------------------------------------
-- Private storage: farmer-photos/<farmer_id>/..., farm-photos/<farm_id>/...
------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('farmer-photos', 'farmer-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('farm-photos', 'farm-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy farmer_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'farmer-photos'
         and public.can_access_farmer(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy farmer_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'farmer-photos'
              and (public.can_access_farmer(public.safe_uuid((storage.foldername(name))[1]), 'edit')
                   or public.can_access_farmer(public.safe_uuid((storage.foldername(name))[1]), 'create')));
create policy farmer_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'farmer-photos'
         and public.can_access_farmer(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

create policy farm_photos_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'farm-photos'
         and public.can_access_farm(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy farm_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'farm-photos'
              and (public.can_access_farm(public.safe_uuid((storage.foldername(name))[1]), 'edit')
                   or public.can_access_farm(public.safe_uuid((storage.foldername(name))[1]), 'create')));
create policy farm_photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'farm-photos'
         and public.can_access_farm(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

------------------------------------------------------------------------------
-- Audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['crops', 'field_officers', 'officer_assignments', 'farmers', 'farm_plots', 'farm_photos'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;
