-- 0033 Marketplace for buyers, aggregators and distributors (client change request Part 6).
-- Buyers get their own roles and portal. Farmers (or their officers) list produce;
-- "ready now" listings are tied to a harvest batch and never exceed its unsold stock.
-- Buyers send inquiries (the farmer's phone stays hidden until the farmer accepts),
-- post purchase requests that are matched against listings, and place orders.
-- Completing an order records the sale, so stock and profit and loss follow.

------------------------------------------------------------------------------
-- Roles and permissions
------------------------------------------------------------------------------
insert into public.roles (key, name, description, sort_order) values
  ('buyer',       'Buyer',            'Buys produce: exporter or local buyer. Own requests and orders only.', 11),
  ('aggregator',  'Crop Aggregator',  'Collects produce from many farmers. Own requests and orders only.', 12),
  ('distributor', 'Distributor',      'Distributes produce. Own requests and orders only.', 13)
on conflict (key) do nothing;

insert into public.permissions (module, action)
select m, a
from unnest(array['produce_listings', 'produce_inquiries', 'purchase_requests', 'produce_orders', 'saved_suppliers', 'buyer_profiles']) m
cross join unnest(array['view', 'create', 'edit', 'delete', 'approve', 'export']) a
on conflict do nothing;

create or replace function pg_temp.grant_perm(p_role text, p_module text, p_actions text[], p_scope text)
returns void language sql as $$
  insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
  select r.id, pm.id, p_scope, r.key not in ('super_admin', 'admin')
  from public.roles r
  join public.permissions pm on pm.module = p_module and pm.submodule = '' and pm.action = any (p_actions)
  where r.key = p_role
  on conflict (role_id, permission_id) do update set scope = excluded.scope;
$$;

do $$
declare
  all_actions constant text[] := array['view', 'create', 'edit', 'delete', 'approve', 'export'];
  m text;
  b text;
begin
  foreach m in array array['produce_listings', 'produce_inquiries', 'purchase_requests', 'produce_orders', 'saved_suppliers', 'buyer_profiles'] loop
    perform pg_temp.grant_perm('admin', m, all_actions, 'all');
    perform pg_temp.grant_perm('management_viewer', m, array['view', 'export'], 'all');
  end loop;
  foreach b in array array['buyer', 'aggregator', 'distributor'] loop
    perform pg_temp.grant_perm(b, 'dashboard', array['view'], 'all');
    perform pg_temp.grant_perm(b, 'produce_listings', array['view'], 'all');
    perform pg_temp.grant_perm(b, 'produce_inquiries', array['view', 'create'], 'own');
    perform pg_temp.grant_perm(b, 'purchase_requests', array['view', 'create', 'edit', 'delete'], 'own');
    perform pg_temp.grant_perm(b, 'produce_orders', array['view', 'create', 'edit'], 'own');
    perform pg_temp.grant_perm(b, 'saved_suppliers', array['view', 'create', 'delete'], 'own');
    perform pg_temp.grant_perm(b, 'buyer_profiles', array['view', 'edit'], 'own');
    perform pg_temp.grant_perm(b, 'price_references', array['view'], 'all');
  end loop;
  perform pg_temp.grant_perm('farmer', 'produce_listings', array['view', 'create', 'edit', 'delete'], 'own');
  perform pg_temp.grant_perm('farmer', 'produce_inquiries', array['view', 'edit'], 'own');
  perform pg_temp.grant_perm('farmer', 'produce_orders', array['view', 'edit'], 'own');
  perform pg_temp.grant_perm('field_officer', 'produce_listings', array['view', 'create', 'edit'], 'assigned');
  perform pg_temp.grant_perm('field_officer', 'produce_inquiries', array['view', 'edit'], 'assigned');
  perform pg_temp.grant_perm('field_officer', 'produce_orders', array['view', 'edit'], 'assigned');
  perform pg_temp.grant_perm('agronomist', 'produce_listings', array['view', 'approve'], 'all');
  perform pg_temp.grant_perm('agronomist', 'purchase_requests', array['view'], 'all');
end
$$;

-- Every other cell of the operational roles exists as "no access, Admin may grant".
insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, null, true
from public.roles r cross join public.permissions pm
where r.key not in ('super_admin', 'admin')
on conflict (role_id, permission_id) do nothing;

create or replace function public.is_buyer()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_key() in ('buyer', 'aggregator', 'distributor'), false);
$$;
grant execute on function public.is_buyer() to authenticated;

-- A notification in the recipient's language.
create or replace function public.notify_l(p_user uuid, p_kind text, p_en text, p_sw text, p_href text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  perform public.notify(p_user, p_kind,
    left(case when (select language from public.profiles where id = p_user) = 'sw' then p_sw else p_en end, 200), null, p_href);
end;
$$;
revoke all on function public.notify_l(uuid, text, text, text, text) from public, anon, authenticated;

------------------------------------------------------------------------------
-- Verified farmers ("farmers with approved profiles")
------------------------------------------------------------------------------
alter table public.farmers add column verified_at timestamptz, add column verified_by uuid references auth.users (id);

create or replace function public.set_farmer_verified(p_farmer uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('farmers', 'approve') then
    raise exception 'Not allowed to verify farmers' using errcode = '42501';
  end if;
  update public.farmers
     set verified_at = case when p_verified then now() end,
         verified_by = case when p_verified then auth.uid() end
   where id = p_farmer and deleted_at is null;
end;
$$;
revoke all on function public.set_farmer_verified(uuid, boolean) from public, anon;
grant execute on function public.set_farmer_verified(uuid, boolean) to authenticated;

------------------------------------------------------------------------------
-- Business profiles
------------------------------------------------------------------------------
create table public.buyer_profiles (
  profile_id       uuid primary key references public.profiles (id) on delete cascade,
  business_name    text not null check (length(business_name) between 2 and 160),
  buyer_type       text check (buyer_type is null or buyer_type in ('exporter', 'local')),
  contact_person   text check (contact_person is null or length(contact_person) <= 120),
  phone            text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  email            citext,
  region_id        smallint references public.regions (id),
  district_id      integer references public.districts (id),
  address          text check (address is null or length(address) <= 300),
  tin              text check (tin is null or length(tin) <= 30),
  crops            text[] not null default '{}',
  description      text check (description is null or length(description) <= 1000),
  notify_matches   boolean not null default true,
  notify_replies   boolean not null default true,
  verified_at      timestamptz,
  verified_by      uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create trigger buyer_profiles_set_updated_at before update on public.buyer_profiles
  for each row execute function public.set_updated_at();
create trigger buyer_profiles_audit after insert or update or delete on public.buyer_profiles
  for each row execute function public.audit_row_change();

-- Only buyer accounts have a business profile; only an approver changes the verified mark.
create or replace function public.buyer_profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p join public.roles r on r.id = p.role_id
                 where p.id = new.profile_id and r.key in ('buyer', 'aggregator', 'distributor')) then
    raise exception 'Only buyer accounts have a business profile' using errcode = '23514';
  end if;
  if not public.has_permission('buyer_profiles', 'approve') then
    if tg_op = 'INSERT' then
      new.verified_at := null; new.verified_by := null;
    else
      new.verified_at := old.verified_at; new.verified_by := old.verified_by;
    end if;
  elsif new.verified_at is not null and (tg_op = 'INSERT' or old.verified_at is null) then
    new.verified_by := auth.uid();
  end if;
  return new;
end;
$$;
create trigger buyer_profiles_guard before insert or update on public.buyer_profiles
  for each row execute function public.buyer_profiles_guard();

alter table public.buyer_profiles enable row level security;
create policy buyer_profiles_select on public.buyer_profiles for select to authenticated
  using (public.scope_allows_owner(public.permission_scope('buyer_profiles', 'view'), profile_id, region_id));
create policy buyer_profiles_insert on public.buyer_profiles for insert to authenticated
  with check (public.scope_allows_owner(public.permission_scope('buyer_profiles', 'edit'), profile_id, region_id));
create policy buyer_profiles_update on public.buyer_profiles for update to authenticated
  using (public.scope_allows_owner(public.permission_scope('buyer_profiles', 'edit'), profile_id, region_id))
  with check (public.scope_allows_owner(public.permission_scope('buyer_profiles', 'edit'), profile_id, region_id));
grant select, insert, update on public.buyer_profiles to authenticated;

-- Name shown to farmers and staff for a buyer (business name, else the person's name).
create or replace function public.buyer_display_name(p_buyer uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select business_name from public.buyer_profiles where profile_id = p_buyer),
                  (select full_name from public.profiles where id = p_buyer));
$$;
revoke all on function public.buyer_display_name(uuid) from public, anon, authenticated;

------------------------------------------------------------------------------
-- Produce listings
------------------------------------------------------------------------------
create sequence public.produce_listing_code_seq;

create table public.produce_listings (
  id                   uuid primary key default gen_random_uuid(),
  listing_code         text not null unique,
  farmer_id            uuid not null references public.farmers (id),
  farm_id              uuid references public.farm_plots (id),
  harvest_id           uuid references public.harvests (id),
  crop                 text not null references public.crops (code),
  variety              text check (variety is null or length(variety) <= 80),
  quantity             numeric(12, 2) not null check (quantity > 0),
  unit                 text not null check (unit in ('kg', 'mt', 'bags', 'crates')),
  weight_per_unit_kg   numeric(8, 2) check (weight_per_unit_kg is null or weight_per_unit_kg > 0),
  quantity_kg          numeric(14, 2) generated always as (
                         case unit when 'kg' then quantity when 'mt' then quantity * 1000
                                   else quantity * weight_per_unit_kg end) stored,
  price_tzs            numeric(14, 2) check (price_tzs is null or price_tzs >= 0),
  price_negotiable     boolean not null default false,
  harvest_date         date,
  region_id            smallint references public.regions (id),
  district_id          integer references public.districts (id),
  ward_id              integer references public.wards (id),
  grade                text check (grade is null or grade in ('export', 'A', 'B', 'C', 'AA', 'AB')),
  grade_verified_at    timestamptz,
  grade_verified_by    uuid references auth.users (id),
  moisture_pct         numeric(4, 1) check (moisture_pct is null or moisture_pct between 0 and 60),
  moisture_verified_at timestamptz,
  moisture_verified_by uuid references auth.users (id),
  production_method    text check (production_method is null or production_method in ('conventional', 'organic', 'other')),
  availability         text not null default 'ready_now' check (availability in ('ready_now', 'scheduled', 'future')),
  available_from       date,
  status               text not null default 'draft' check (status in ('draft', 'published', 'paused', 'closed')),
  description          text check (description is null or length(description) <= 1000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid references auth.users (id) default auth.uid(),
  deleted_at           timestamptz,
  constraint produce_listings_unit_weight check (unit in ('kg', 'mt') or weight_per_unit_kg is not null),
  constraint produce_listings_price check (price_tzs is not null or price_negotiable),
  constraint produce_listings_ready_harvest check (availability <> 'ready_now' or harvest_id is not null),
  constraint produce_listings_when check (availability = 'ready_now' or available_from is not null)
);

create index produce_listings_farmer_idx on public.produce_listings (farmer_id);
create index produce_listings_crop_idx on public.produce_listings (crop) where status = 'published' and deleted_at is null;
create index produce_listings_harvest_idx on public.produce_listings (harvest_id);

-- Unsold kg of a harvest batch.
create or replace function public.harvest_remaining_kg(p_harvest uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select greatest(coalesce(h.quantity_kg, 0) - public.harvest_allocated_kg(h.id), 0)
  from public.harvests h where h.id = p_harvest and h.deleted_at is null;
$$;
revoke all on function public.harvest_remaining_kg(uuid) from public, anon;
grant execute on function public.harvest_remaining_kg(uuid) to authenticated;

create or replace function public.produce_listings_prepare()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  h record;
  v_remaining numeric;
  v_verifier boolean := public.has_permission('produce_listings', 'approve');
begin
  if tg_op = 'INSERT' then
    new.listing_code := 'PL-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.produce_listing_code_seq')::text, 4, '0');
  else
    new.listing_code := old.listing_code;
    new.farmer_id := old.farmer_id;
  end if;
  if new.harvest_id is not null then
    select * into h from public.harvests where id = new.harvest_id and deleted_at is null;
    if h.id is null or h.farmer_id <> new.farmer_id then
      raise exception 'The harvest batch does not belong to this farmer' using errcode = '23514';
    end if;
    new.crop := coalesce(h.crop, new.crop);
    new.farm_id := coalesce(new.farm_id, h.farm_id);
    new.harvest_date := coalesce(new.harvest_date, h.harvested_on);
    new.variety := coalesce(new.variety, h.variety);
  end if;
  if new.farm_id is not null and new.region_id is null then
    select fp.region_id, fp.district_id, fp.ward_id into new.region_id, new.district_id, new.ward_id
    from public.farm_plots fp where fp.id = new.farm_id;
  end if;
  if new.region_id is null then
    select f.region_id, f.district_id, f.ward_id into new.region_id, new.district_id, new.ward_id
    from public.farmers f where f.id = new.farmer_id;
  end if;
  if new.availability = 'ready_now' and new.status = 'published' and new.deleted_at is null then
    v_remaining := public.harvest_remaining_kg(new.harvest_id);
    -- quantity_kg is generated after BEFORE triggers run, so work it out here.
    if (case new.unit when 'kg' then new.quantity when 'mt' then new.quantity * 1000
                      else new.quantity * new.weight_per_unit_kg end) > coalesce(v_remaining, 0) then
      raise exception 'Only % kg of this harvest is unsold; a ready-now listing cannot offer more', coalesce(v_remaining, 0)
        using errcode = '23514';
    end if;
  end if;
  -- Verified marks: set only through verify_listing; a changed value loses its mark.
  if tg_op = 'INSERT' then
    new.grade_verified_at := null; new.grade_verified_by := null;
    new.moisture_verified_at := null; new.moisture_verified_by := null;
  elsif coalesce(current_setting('hyalo.verifying', true), 'off') <> 'on' or not v_verifier then
    if new.grade is distinct from old.grade then
      new.grade_verified_at := null; new.grade_verified_by := null;
    else
      new.grade_verified_at := old.grade_verified_at; new.grade_verified_by := old.grade_verified_by;
    end if;
    if new.moisture_pct is distinct from old.moisture_pct then
      new.moisture_verified_at := null; new.moisture_verified_by := null;
    else
      new.moisture_verified_at := old.moisture_verified_at; new.moisture_verified_by := old.moisture_verified_by;
    end if;
  end if;
  return new;
end;
$$;
create trigger produce_listings_prepare before insert or update on public.produce_listings
  for each row execute function public.produce_listings_prepare();
create trigger produce_listings_set_updated_at before update on public.produce_listings
  for each row execute function public.set_updated_at();
create trigger produce_listings_audit after insert or update or delete on public.produce_listings
  for each row execute function public.audit_row_change();

create or replace function public.verify_listing(p_listing uuid, p_grade boolean, p_moisture boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('produce_listings', 'approve') then
    raise exception 'Not allowed to verify listings' using errcode = '42501';
  end if;
  perform set_config('hyalo.verifying', 'on', true);
  update public.produce_listings set
    grade_verified_at = case when p_grade and grade is not null then now() end,
    grade_verified_by = case when p_grade and grade is not null then auth.uid() end,
    moisture_verified_at = case when p_moisture and moisture_pct is not null then now() end,
    moisture_verified_by = case when p_moisture and moisture_pct is not null then auth.uid() end
  where id = p_listing and deleted_at is null;
  perform set_config('hyalo.verifying', 'off', true);
end;
$$;
revoke all on function public.verify_listing(uuid, boolean, boolean) from public, anon;
grant execute on function public.verify_listing(uuid, boolean, boolean) to authenticated;

alter table public.produce_listings enable row level security;
create policy produce_listings_select on public.produce_listings for select to authenticated
  using ((deleted_at is null and status = 'published' and public.has_permission('produce_listings', 'view'))
         or (not public.is_buyer() and public.can_access_farmer(farmer_id, 'view', 'produce_listings')));
create policy produce_listings_insert on public.produce_listings for insert to authenticated
  with check (not public.is_buyer() and public.can_access_farmer(farmer_id, 'create', 'produce_listings'));
create policy produce_listings_update on public.produce_listings for update to authenticated
  using (not public.is_buyer() and public.can_access_farmer(farmer_id, 'edit', 'produce_listings'))
  with check (not public.is_buyer() and public.can_access_farmer(farmer_id, 'edit', 'produce_listings'));
grant select, insert, update on public.produce_listings to authenticated;

create or replace function public.can_access_listing(p_listing uuid, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when p_action = 'view' and l.status = 'published' and public.has_permission('produce_listings', 'view') then true
      when public.is_buyer() then false
      else public.can_access_farmer(l.farmer_id, p_action, 'produce_listings') end
    from public.produce_listings l where l.id = p_listing and l.deleted_at is null), false);
$$;
grant execute on function public.can_access_listing(uuid, text) to authenticated;

-- Photos and certificates.
create table public.produce_listing_files (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.produce_listings (id),
  kind         text not null check (kind in ('photo', 'certificate')),
  storage_path text not null unique,
  file_name    text not null check (length(file_name) between 1 and 200),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer check (size_bytes is null or size_bytes between 1 and 5242880),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  constraint produce_listing_files_photo check (kind = 'certificate' or mime_type <> 'application/pdf')
);
create index produce_listing_files_listing_idx on public.produce_listing_files (listing_id);
alter table public.produce_listing_files enable row level security;
create policy produce_listing_files_select on public.produce_listing_files for select to authenticated
  using (public.can_access_listing(listing_id, 'view'));
create policy produce_listing_files_insert on public.produce_listing_files for insert to authenticated
  with check (public.can_access_listing(listing_id, 'edit') or public.can_access_listing(listing_id, 'create'));
create policy produce_listing_files_delete on public.produce_listing_files for delete to authenticated
  using (public.can_access_listing(listing_id, 'edit'));
grant select, insert, delete on public.produce_listing_files to authenticated;
create trigger produce_listing_files_audit after insert or update or delete on public.produce_listing_files
  for each row execute function public.audit_row_change();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('produce-listings', 'produce-listings', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy produce_listings_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'produce-listings' and public.can_access_listing(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy produce_listings_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'produce-listings'
              and (public.can_access_listing(public.safe_uuid((storage.foldername(name))[1]), 'edit')
                   or public.can_access_listing(public.safe_uuid((storage.foldername(name))[1]), 'create')));
create policy produce_listings_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'produce-listings' and public.can_access_listing(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

------------------------------------------------------------------------------
-- Inquiries
------------------------------------------------------------------------------
create table public.produce_inquiries (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references public.produce_listings (id),
  buyer_id      uuid not null references public.profiles (id) default auth.uid(),
  quantity_kg   numeric(14, 2) check (quantity_kg is null or quantity_kg > 0),
  message       text not null check (length(message) between 1 and 1000),
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  reply         text check (reply is null or length(reply) <= 1000),
  responded_at  timestamptz,
  responded_by  uuid references auth.users (id),
  created_at    timestamptz not null default now()
);
create index produce_inquiries_listing_idx on public.produce_inquiries (listing_id);
create index produce_inquiries_buyer_idx on public.produce_inquiries (buyer_id, created_at desc);

alter table public.produce_inquiries enable row level security;
create policy produce_inquiries_select on public.produce_inquiries for select to authenticated
  using (buyer_id = auth.uid()
         or (not public.is_buyer() and exists (select 1 from public.produce_listings l where l.id = listing_id
               and public.can_access_farmer(l.farmer_id, 'view', 'produce_inquiries'))));
create policy produce_inquiries_insert on public.produce_inquiries for insert to authenticated
  with check (buyer_id = auth.uid() and public.is_buyer() and status = 'pending'
              and public.has_permission('produce_inquiries', 'create')
              and exists (select 1 from public.produce_listings l where l.id = listing_id and l.status = 'published' and l.deleted_at is null));
grant select, insert on public.produce_inquiries to authenticated;
create trigger produce_inquiries_audit after insert or update or delete on public.produce_inquiries
  for each row execute function public.audit_row_change();

-- Farmer-side people to tell about a listing: the farmer's own account and their officers.
create or replace function public.listing_contacts(p_listing uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select f.profile_id from public.produce_listings l join public.farmers f on f.id = l.farmer_id
   where l.id = p_listing and f.profile_id is not null
  union
  select fo.profile_id from public.produce_listings l
    join public.officer_assignments a on a.farmer_id = l.farmer_id and a.ends_on is null
    join public.field_officers fo on fo.id = a.officer_id
   where l.id = p_listing and fo.profile_id is not null;
$$;
revoke all on function public.listing_contacts(uuid) from public, anon, authenticated;

create or replace function public.produce_inquiries_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  l record;
begin
  select listing_code, crop into l from public.produce_listings where id = new.listing_id;
  for u in select * from public.listing_contacts(new.listing_id) loop
    perform public.notify_l(u, 'produce_inquiry',
      'New buyer inquiry for listing ' || l.listing_code, 'Ombi jipya la mnunuzi kwa tangazo ' || l.listing_code,
      '/marketplace/inquiries');
  end loop;
  return new;
end;
$$;
create trigger produce_inquiries_notify after insert on public.produce_inquiries
  for each row execute function public.produce_inquiries_notify();

create or replace function public.respond_inquiry(p_inquiry uuid, p_accept boolean, p_reply text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  q record;
begin
  select i.*, l.farmer_id, l.listing_code into q
  from public.produce_inquiries i join public.produce_listings l on l.id = i.listing_id where i.id = p_inquiry;
  if q.id is null or public.is_buyer() or not public.can_access_farmer(q.farmer_id, 'edit', 'produce_inquiries') then
    raise exception 'Not allowed to answer this inquiry' using errcode = '42501';
  end if;
  if q.status <> 'pending' then
    raise exception 'This inquiry has already been answered' using errcode = '23514';
  end if;
  update public.produce_inquiries
     set status = case when p_accept then 'accepted' else 'declined' end,
         reply = nullif(left(trim(coalesce(p_reply, '')), 1000), ''),
         responded_at = now(), responded_by = auth.uid()
   where id = p_inquiry;
  if coalesce((select notify_replies from public.buyer_profiles where profile_id = q.buyer_id), true) then
    perform public.notify_l(q.buyer_id, 'produce_inquiry_reply',
      case when p_accept then 'Your inquiry on ' || q.listing_code || ' was accepted' else 'Your inquiry on ' || q.listing_code || ' was declined' end,
      case when p_accept then 'Ombi lako kwa ' || q.listing_code || ' limekubaliwa' else 'Ombi lako kwa ' || q.listing_code || ' limekataliwa' end,
      '/market/orders?tab=inquiries');
  end if;
end;
$$;

create or replace function public.withdraw_inquiry(p_inquiry uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.produce_inquiries set status = 'withdrawn'
   where id = p_inquiry and buyer_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'Only your own open inquiries can be withdrawn' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.respond_inquiry(uuid, boolean, text), public.withdraw_inquiry(uuid) from public, anon;
grant execute on function public.respond_inquiry(uuid, boolean, text), public.withdraw_inquiry(uuid) to authenticated;

------------------------------------------------------------------------------
-- Orders
------------------------------------------------------------------------------
create sequence public.produce_order_code_seq;

create table public.produce_orders (
  id                 uuid primary key default gen_random_uuid(),
  order_code         text not null unique,
  buyer_id           uuid not null references public.profiles (id) default auth.uid(),
  listing_id         uuid not null references public.produce_listings (id),
  farmer_id          uuid not null references public.farmers (id),
  request_id         uuid,
  quantity_kg        numeric(14, 2) not null check (quantity_kg > 0),
  price_tzs_per_kg   numeric(14, 2) not null check (price_tzs_per_kg >= 0),
  total_tzs          numeric(16, 2) generated always as (round(quantity_kg * price_tzs_per_kg, 2)) stored,
  delivery_location  text check (delivery_location is null or length(delivery_location) <= 200),
  delivery_date      date,
  notes              text check (notes is null or length(notes) <= 1000),
  status             text not null default 'pending'
                       check (status in ('pending', 'confirmed', 'in_transit', 'delivered', 'completed', 'declined', 'cancelled')),
  status_note        text check (status_note is null or length(status_note) <= 500),
  sale_id            uuid references public.harvest_sales (id),
  confirmed_at       timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index produce_orders_buyer_idx on public.produce_orders (buyer_id, created_at desc);
create index produce_orders_farmer_idx on public.produce_orders (farmer_id);
create index produce_orders_listing_idx on public.produce_orders (listing_id);

-- What a listing can still supply: for ready-now listings never more than the batch's unsold stock.
create or replace function public.listing_available_kg(p_listing uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select case when l.availability = 'ready_now' then least(l.quantity_kg, coalesce(public.harvest_remaining_kg(l.harvest_id), 0))
              else l.quantity_kg end
         - coalesce((select sum(o.quantity_kg) from public.produce_orders o
                     where o.listing_id = l.id and o.status in ('pending', 'confirmed', 'in_transit', 'delivered')), 0)
  from public.produce_listings l where l.id = p_listing;
$$;

create or replace function public.produce_orders_prepare()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l record;
  v_available numeric;
begin
  if tg_op = 'INSERT' then
    select * into l from public.produce_listings where id = new.listing_id and deleted_at is null for update;
    if l.id is null or l.status <> 'published' then
      raise exception 'This listing is not open for orders' using errcode = '23514';
    end if;
    new.order_code := 'PO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.produce_order_code_seq')::text, 4, '0');
    new.farmer_id := l.farmer_id;
    new.status := 'pending';
    new.sale_id := null; new.confirmed_at := null; new.completed_at := null;
    v_available := public.listing_available_kg(l.id);
    if new.quantity_kg > coalesce(v_available, 0) then
      raise exception 'Only % kg is available on this listing', greatest(coalesce(v_available, 0), 0) using errcode = '23514';
    end if;
  else
    -- Status, sale and timestamps change only through set_produce_order_status.
    if coalesce(current_setting('hyalo.order_status', true), 'off') <> 'on' then
      new.status := old.status; new.sale_id := old.sale_id;
      new.confirmed_at := old.confirmed_at; new.completed_at := old.completed_at; new.status_note := old.status_note;
    end if;
    new.order_code := old.order_code; new.buyer_id := old.buyer_id; new.listing_id := old.listing_id; new.farmer_id := old.farmer_id;
    if old.status not in ('pending') and (new.quantity_kg <> old.quantity_kg or new.price_tzs_per_kg <> old.price_tzs_per_kg) then
      raise exception 'Quantity and price are fixed once the order is confirmed' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger produce_orders_prepare before insert or update on public.produce_orders
  for each row execute function public.produce_orders_prepare();
create trigger produce_orders_set_updated_at before update on public.produce_orders
  for each row execute function public.set_updated_at();
create trigger produce_orders_audit after insert or update or delete on public.produce_orders
  for each row execute function public.audit_row_change();

alter table public.produce_orders enable row level security;
create policy produce_orders_select on public.produce_orders for select to authenticated
  using (buyer_id = auth.uid()
         or (not public.is_buyer() and public.can_access_farmer(farmer_id, 'view', 'produce_orders')));
create policy produce_orders_insert on public.produce_orders for insert to authenticated
  with check (buyer_id = auth.uid() and public.is_buyer() and public.has_permission('produce_orders', 'create'));
create policy produce_orders_update on public.produce_orders for update to authenticated
  using (buyer_id = auth.uid() and status = 'pending')
  with check (buyer_id = auth.uid());
grant select, insert, update on public.produce_orders to authenticated;

create or replace function public.produce_orders_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  u uuid;
begin
  for u in select * from public.listing_contacts(new.listing_id) loop
    perform public.notify_l(u, 'produce_order', 'New order ' || new.order_code || ' from a buyer',
      'Oda mpya ' || new.order_code || ' kutoka kwa mnunuzi', '/marketplace/produce-orders');
  end loop;
  return new;
end;
$$;
create trigger produce_orders_notify after insert on public.produce_orders
  for each row execute function public.produce_orders_notify();

-- Moves an order along. Farmer side: confirm or decline, then in transit and delivered.
-- Buyer: cancel before delivery, and complete once delivered. Staff with full edit can do either.
-- Completing records the sale against the farmer's stock (refused if the stock is gone).
create or replace function public.set_produce_order_status(p_order uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_buyer boolean;
  v_farmer boolean;
  v_staff boolean;
  v_sale uuid;
  v_left numeric;
  l record;
  b record;
  u uuid;
begin
  select * into o from public.produce_orders where id = p_order for update;
  if o.id is null then raise exception 'Unknown order' using errcode = '42501'; end if;
  v_buyer := o.buyer_id = auth.uid();
  v_staff := public.permission_scope('produce_orders', 'edit') = 'all' and not public.is_buyer();
  v_farmer := not public.is_buyer() and public.can_access_farmer(o.farmer_id, 'edit', 'produce_orders');
  if not (
       (p_status in ('confirmed', 'declined') and o.status = 'pending' and (v_farmer or v_staff))
    or (p_status = 'in_transit' and o.status = 'confirmed' and (v_farmer or v_staff))
    or (p_status = 'delivered' and o.status in ('confirmed', 'in_transit') and (v_farmer or v_staff))
    or (p_status = 'completed' and o.status = 'delivered' and (v_buyer or v_staff))
    or (p_status = 'cancelled' and o.status in ('pending', 'confirmed') and (v_buyer or v_staff))
  ) then
    raise exception 'This change is not allowed for this order' using errcode = '42501';
  end if;
  if p_status = 'confirmed' and o.quantity_kg > coalesce(public.listing_available_kg(o.listing_id), 0) + o.quantity_kg then
    raise exception 'The listing no longer has enough stock' using errcode = '23514';
  end if;
  if p_status = 'completed' then
    select * into l from public.produce_listings where id = o.listing_id;
    perform set_config('hyalo.manual_allocation', 'on', true);
    insert into public.harvest_sales (farmer_id, farm_id, crop, sold_on, quantity, unit, unit_price_tzs, buyer,
                                      payment_status, notes, sale_type)
    values (o.farmer_id, l.farm_id, l.crop, current_date, o.quantity_kg, 'kg', o.price_tzs_per_kg,
            left(public.buyer_display_name(o.buyer_id), 120), 'unpaid', 'Marketplace order ' || o.order_code, 'wholesale')
    returning id into v_sale;
    -- Take the stock: the listing's own batch first, then the farmer's oldest batches of the crop.
    v_left := o.quantity_kg;
    for b in
      select h.id, public.harvest_remaining_kg(h.id) as kg
      from public.harvests h
      where h.farmer_id = o.farmer_id and h.crop = l.crop and h.deleted_at is null and h.quantity_kg is not null
      order by (h.id = l.harvest_id) desc, h.harvested_on, h.id
    loop
      exit when v_left <= 0;
      continue when b.kg <= 0;
      insert into public.sale_allocations (sale_id, harvest_id, quantity_kg) values (v_sale, b.id, least(b.kg, v_left));
      v_left := v_left - least(b.kg, v_left);
    end loop;
    if v_left > 0 then
      raise exception 'Not enough unsold stock to complete this order (% kg short)', v_left using errcode = '23514';
    end if;
    perform set_config('hyalo.manual_allocation', 'off', true);
  end if;
  perform set_config('hyalo.order_status', 'on', true);
  update public.produce_orders set
    status = p_status,
    status_note = nullif(left(trim(coalesce(p_note, '')), 500), ''),
    confirmed_at = case when p_status = 'confirmed' then now() else confirmed_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end,
    sale_id = coalesce(v_sale, sale_id)
  where id = p_order;
  perform set_config('hyalo.order_status', 'off', true);

  if v_buyer then
    for u in select * from public.listing_contacts(o.listing_id) loop
      perform public.notify_l(u, 'produce_order', 'Order ' || o.order_code || ': ' || replace(p_status, '_', ' '),
        'Oda ' || o.order_code || ' imebadilika hali', '/marketplace/produce-orders');
    end loop;
  else
    perform public.notify_l(o.buyer_id, 'produce_order', 'Order ' || o.order_code || ': ' || replace(p_status, '_', ' '),
      'Oda ' || o.order_code || ' imebadilika hali', '/market/orders');
  end if;
end;
$$;
revoke all on function public.set_produce_order_status(uuid, text, text) from public, anon;
grant execute on function public.set_produce_order_status(uuid, text, text) to authenticated;

------------------------------------------------------------------------------
-- Purchase requests and matching
------------------------------------------------------------------------------
create sequence public.purchase_request_code_seq;

create table public.purchase_requests (
  id                 uuid primary key default gen_random_uuid(),
  request_code       text not null unique,
  buyer_id           uuid not null references public.profiles (id) default auth.uid(),
  crop               text not null references public.crops (code),
  variety            text check (variety is null or length(variety) <= 80),
  quantity           numeric(12, 2) not null check (quantity > 0),
  unit               text not null check (unit in ('kg', 'mt')),
  quantity_kg        numeric(14, 2) generated always as (case unit when 'mt' then quantity * 1000 else quantity end) stored,
  grade              text check (grade is null or grade in ('export', 'A', 'B', 'C', 'AA', 'AB')),
  max_moisture_pct   numeric(4, 1) check (max_moisture_pct is null or max_moisture_pct between 0 and 60),
  source_region_ids  smallint[] not null default '{}',
  delivery_location  text check (delivery_location is null or length(delivery_location) <= 200),
  delivery_from      date,
  delivery_to        date,
  price_tzs_per_kg   numeric(14, 2) check (price_tzs_per_kg is null or price_tzs_per_kg >= 0),
  negotiable         boolean not null default false,
  buyer_type         text check (buyer_type is null or buyer_type in ('exporter', 'local')),
  notes              text check (notes is null or length(notes) <= 1000),
  status             text not null default 'open' check (status in ('open', 'fulfilled', 'closed', 'cancelled')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint purchase_requests_price check (price_tzs_per_kg is not null or negotiable),
  constraint purchase_requests_period check (delivery_to is null or delivery_from is null or delivery_to >= delivery_from)
);
create index purchase_requests_buyer_idx on public.purchase_requests (buyer_id, created_at desc);
create index purchase_requests_open_idx on public.purchase_requests (crop) where status = 'open' and deleted_at is null;

alter table public.produce_orders add constraint produce_orders_request_fk foreign key (request_id) references public.purchase_requests (id);

create or replace function public.purchase_requests_prepare()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.request_code := 'PR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.purchase_request_code_seq')::text, 4, '0');
    new.buyer_type := coalesce(new.buyer_type, (select buyer_type from public.buyer_profiles where profile_id = new.buyer_id));
  else
    new.request_code := old.request_code; new.buyer_id := old.buyer_id;
  end if;
  return new;
end;
$$;
create trigger purchase_requests_prepare before insert or update on public.purchase_requests
  for each row execute function public.purchase_requests_prepare();
create trigger purchase_requests_set_updated_at before update on public.purchase_requests
  for each row execute function public.set_updated_at();
create trigger purchase_requests_audit after insert or update or delete on public.purchase_requests
  for each row execute function public.audit_row_change();

alter table public.purchase_requests enable row level security;
create policy purchase_requests_select on public.purchase_requests for select to authenticated
  using ((deleted_at is null or public.permission_scope('purchase_requests', 'delete') = 'all')
         and (buyer_id = auth.uid() or (not public.is_buyer() and public.permission_scope('purchase_requests', 'view') = 'all')));
create policy purchase_requests_insert on public.purchase_requests for insert to authenticated
  with check (buyer_id = auth.uid() and public.has_permission('purchase_requests', 'create'));
create policy purchase_requests_update on public.purchase_requests for update to authenticated
  using (buyer_id = auth.uid() and public.has_permission('purchase_requests', 'edit'))
  with check (buyer_id = auth.uid());
grant select, insert, update on public.purchase_requests to authenticated;

create table public.request_matches (
  request_id    uuid not null references public.purchase_requests (id) on delete cascade,
  listing_id    uuid not null references public.produce_listings (id),
  rank          integer not null,
  score         numeric(5, 1) not null,
  available_kg  numeric(14, 2) not null,
  matched_kg    numeric(14, 2) not null,
  reasons       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  primary key (request_id, listing_id)
);
create index request_matches_listing_idx on public.request_matches (listing_id);
alter table public.request_matches enable row level security;
create policy request_matches_select on public.request_matches for select to authenticated
  using (exists (select 1 from public.purchase_requests r where r.id = request_id)
         or (not public.is_buyer() and public.can_access_listing(listing_id, 'view')));
grant select on public.request_matches to authenticated;

-- Ranks published listings for a request. Score (0-100): crop is required; grade 20,
-- moisture 15, sourcing region 20, quantity 20 (share of what is needed), timing 15,
-- plus 10 for a verified farmer. Matches are filled best first until the requested
-- amount is covered, so several farmers can make up one large quantity.
create or replace function public.refresh_request_matches(p_request uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record;
  m record;
  v_left numeric;
  v_rank integer := 0;
  v_take numeric;
  v_total numeric := 0;
  v_new uuid[];
  u uuid;
begin
  select * into r from public.purchase_requests where id = p_request;
  if r.id is null then return null; end if;
  select array_agg(listing_id) into v_new from public.request_matches where request_id = p_request;
  delete from public.request_matches where request_id = p_request;
  if r.status <> 'open' or r.deleted_at is not null then
    return jsonb_build_object('matched_kg', 0, 'requested_kg', r.quantity_kg, 'matches', 0);
  end if;
  v_left := r.quantity_kg;
  for m in
    with c as (
      select l.id, a.available_kg, l.grade, l.moisture_pct, l.region_id, l.availability,
             (case when r.grade is null then 20 when l.grade = r.grade then case when l.grade_verified_at is not null then 20 else 16 end else 0 end) as s_grade,
             (case when r.max_moisture_pct is null then 15 when l.moisture_pct is null then 5
                   when l.moisture_pct <= r.max_moisture_pct then case when l.moisture_verified_at is not null then 15 else 12 end else 0 end) as s_moisture,
             (case when cardinality(r.source_region_ids) = 0 or l.region_id = any (r.source_region_ids) then 20 else 0 end) as s_region,
             round(20 * least(1, a.available_kg / nullif(r.quantity_kg, 0)), 1) as s_quantity,
             (case when l.availability = 'ready_now' then 15
                   when r.delivery_to is null or l.available_from <= r.delivery_to then 10 else 0 end) as s_timing,
             (case when f.verified_at is not null then 10 else 0 end) as s_verified
      from public.produce_listings l
      join public.farmers f on f.id = l.farmer_id
      cross join lateral (select public.listing_available_kg(l.id) as available_kg) a
      where l.status = 'published' and l.deleted_at is null and l.crop = r.crop and a.available_kg > 0
    )
    select c.*, (s_grade + s_moisture + s_region + s_quantity + s_timing + s_verified) as score
    from c order by score desc, available_kg desc, id
  loop
    v_rank := v_rank + 1;
    v_take := least(m.available_kg, greatest(v_left, 0));
    v_left := v_left - v_take;
    v_total := v_total + v_take;
    insert into public.request_matches (request_id, listing_id, rank, score, available_kg, matched_kg, reasons)
    values (p_request, m.id, v_rank, least(m.score, 100), m.available_kg, v_take,
            jsonb_build_object('grade', m.s_grade, 'moisture', m.s_moisture, 'region', m.s_region,
                               'quantity', m.s_quantity, 'timing', m.s_timing, 'verified', m.s_verified));
    -- Tell the farmer side the first time their listing matches this request.
    if v_new is null or not (m.id = any (v_new)) then
      for u in select * from public.listing_contacts(m.id) loop
        perform public.notify_l(u, 'request_match',
          'A buyer request ' || r.request_code || ' matches your listing', 'Ombi la mnunuzi ' || r.request_code || ' linalingana na tangazo lako',
          '/marketplace/listings');
      end loop;
    end if;
  end loop;
  return jsonb_build_object('matched_kg', v_total, 'requested_kg', r.quantity_kg, 'matches', v_rank);
end;
$$;
revoke all on function public.refresh_request_matches(uuid) from public, anon, authenticated;

-- After a request is saved: rank matches, tell the buyer, and invite farmers who
-- hold unsold stock of the crop but have not listed it yet.
create or replace function public.purchase_requests_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  u uuid;
begin
  v := public.refresh_request_matches(new.id);
  if new.status = 'open' and new.deleted_at is null
     and coalesce((select notify_matches from public.buyer_profiles where profile_id = new.buyer_id), true) then
    perform public.notify_l(new.buyer_id, 'request_match',
      new.request_code || ': ' || (v ->> 'matches') || ' matches, ' || round((v ->> 'matched_kg')::numeric) || ' of ' || round(new.quantity_kg) || ' kg',
      new.request_code || ': yamelingana ' || (v ->> 'matches') || ', kg ' || round((v ->> 'matched_kg')::numeric) || ' kati ya ' || round(new.quantity_kg),
      '/market/requests/' || new.id);
  end if;
  if tg_op = 'INSERT' and new.status = 'open' then
    for u in
      select distinct f.profile_id
      from public.harvests h join public.farmers f on f.id = h.farmer_id
      where h.deleted_at is null and h.crop = new.crop and f.profile_id is not null and f.deleted_at is null
        and public.harvest_remaining_kg(h.id) > 0
        and (cardinality(new.source_region_ids) = 0 or f.region_id = any (new.source_region_ids))
        and not exists (select 1 from public.produce_listings l where l.farmer_id = f.id and l.crop = new.crop
                          and l.status = 'published' and l.deleted_at is null)
      limit 200
    loop
      perform public.notify_l(u, 'request_stock',
        'A buyer is looking for your crop. List your harvest to be matched.',
        'Mnunuzi anatafuta zao lako. Tangaza mavuno yako ili ulinganishwe.', '/marketplace/listings');
    end loop;
  end if;
  return null;
end;
$$;
create trigger purchase_requests_after after insert or update on public.purchase_requests
  for each row execute function public.purchase_requests_after();

-- A listing published or changed: re-rank the open requests for its crop.
create or replace function public.produce_listings_rematch()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  q uuid;
begin
  for q in select id from public.purchase_requests
           where status = 'open' and deleted_at is null
             and (crop = new.crop or (tg_op = 'UPDATE' and crop = old.crop)) loop
    perform public.refresh_request_matches(q);
  end loop;
  return null;
end;
$$;
create trigger produce_listings_rematch_ins after insert on public.produce_listings
  for each row when (new.status = 'published') execute function public.produce_listings_rematch();
create trigger produce_listings_rematch_upd after update on public.produce_listings
  for each row when (new.status = 'published' or old.status = 'published') execute function public.produce_listings_rematch();

-- Buyers re-run matching on demand (for example after new listings).
create or replace function public.rematch_purchase_request(p_request uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.purchase_requests where id = p_request
                   and (buyer_id = auth.uid() or (not public.is_buyer() and public.permission_scope('purchase_requests', 'view') = 'all'))) then
    raise exception 'Unknown request' using errcode = '42501';
  end if;
  return public.refresh_request_matches(p_request);
end;
$$;
revoke all on function public.rematch_purchase_request(uuid) from public, anon;
grant execute on function public.rematch_purchase_request(uuid) to authenticated;

------------------------------------------------------------------------------
-- Saved suppliers
------------------------------------------------------------------------------
create table public.saved_suppliers (
  buyer_id    uuid not null references public.profiles (id) default auth.uid(),
  farmer_id   uuid not null references public.farmers (id),
  note        text check (note is null or length(note) <= 300),
  created_at  timestamptz not null default now(),
  primary key (buyer_id, farmer_id)
);
alter table public.saved_suppliers enable row level security;
create policy saved_suppliers_select on public.saved_suppliers for select to authenticated using (buyer_id = auth.uid());
create policy saved_suppliers_insert on public.saved_suppliers for insert to authenticated
  with check (buyer_id = auth.uid() and public.has_permission('saved_suppliers', 'create'));
create policy saved_suppliers_delete on public.saved_suppliers for delete to authenticated using (buyer_id = auth.uid());
grant select, insert, delete on public.saved_suppliers to authenticated;

------------------------------------------------------------------------------
-- Views. Buyers may not read farmer records, so the views that show supplier
-- names run as their owner and repeat the access rule in their WHERE clause.
-- They never include a farmer's phone, except an accepted inquiry's.
------------------------------------------------------------------------------
create view public.produce_listings_list as
select l.*, public.listing_available_kg(l.id) as available_kg,
       f.full_name as farmer_name, f.farmer_code, (f.verified_at is not null) as farmer_verified,
       fp.farm_code, r.name as region_name, d.name as district_name, w.name as ward_name,
       c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       (select pf.storage_path from public.produce_listing_files pf where pf.listing_id = l.id and pf.kind = 'photo' order by pf.created_at limit 1) as photo_path,
       (select count(*) from public.produce_listing_files pf where pf.listing_id = l.id and pf.kind = 'photo')::int as photo_count,
       (select count(*) from public.produce_listing_files pf where pf.listing_id = l.id and pf.kind = 'certificate')::int as certificate_count,
       exists (select 1 from public.saved_suppliers s where s.buyer_id = auth.uid() and s.farmer_id = l.farmer_id) as saved,
       (select i.status from public.produce_inquiries i where i.listing_id = l.id and i.buyer_id = auth.uid() order by i.created_at desc limit 1) as my_inquiry_status,
       (select count(*) from public.produce_inquiries i where i.listing_id = l.id and i.status = 'pending')::int as pending_inquiries
from public.produce_listings l
join public.farmers f on f.id = l.farmer_id
left join public.farm_plots fp on fp.id = l.farm_id
left join public.regions r on r.id = l.region_id
left join public.districts d on d.id = l.district_id
left join public.wards w on w.id = l.ward_id
left join public.crops c on c.code = l.crop
where (l.deleted_at is null and l.status = 'published' and public.has_permission('produce_listings', 'view'))
   or (not public.is_buyer() and public.can_access_farmer(l.farmer_id, 'view', 'produce_listings'));

create view public.produce_inquiries_list as
select i.*, l.listing_code, l.crop, l.farmer_id, c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       f.full_name as farmer_name, f.farmer_code,
       case when i.status = 'accepted' then f.phone end as farmer_phone,
       public.buyer_display_name(i.buyer_id) as buyer_name,
       case when not public.is_buyer() then coalesce(bp.phone, p.phone) end as buyer_phone,
       r.name as region_name
from public.produce_inquiries i
join public.produce_listings l on l.id = i.listing_id
join public.farmers f on f.id = l.farmer_id
left join public.crops c on c.code = l.crop
left join public.regions r on r.id = l.region_id
left join public.buyer_profiles bp on bp.profile_id = i.buyer_id
left join public.profiles p on p.id = i.buyer_id
where i.buyer_id = auth.uid()
   or (not public.is_buyer() and public.can_access_farmer(l.farmer_id, 'view', 'produce_inquiries'));

create view public.produce_orders_list as
select o.*, l.listing_code, l.crop, c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       f.full_name as farmer_name, f.farmer_code, r.name as region_name,
       public.buyer_display_name(o.buyer_id) as buyer_name,
       case when o.status in ('confirmed', 'in_transit', 'delivered', 'completed') then f.phone end as farmer_phone
from public.produce_orders o
join public.produce_listings l on l.id = o.listing_id
join public.farmers f on f.id = o.farmer_id
left join public.crops c on c.code = l.crop
left join public.regions r on r.id = l.region_id
where o.buyer_id = auth.uid()
   or (not public.is_buyer() and public.can_access_farmer(o.farmer_id, 'view', 'produce_orders'));

create view public.purchase_requests_list with (security_invoker = true) as
select q.*, c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       public.buyer_display_name(q.buyer_id) as buyer_name,
       (select coalesce(sum(m.matched_kg), 0) from public.request_matches m where m.request_id = q.id) as matched_kg,
       (select count(*) from public.request_matches m where m.request_id = q.id)::int as match_count,
       (select string_agg(rg.name, ', ' order by rg.name) from public.regions rg where rg.id = any (q.source_region_ids)) as source_region_names
from public.purchase_requests q
left join public.crops c on c.code = q.crop;

create view public.request_matches_list as
select m.*, l.listing_code, l.crop, l.variety, l.grade, (l.grade_verified_at is not null) as grade_verified,
       l.moisture_pct, (l.moisture_verified_at is not null) as moisture_verified, l.availability, l.available_from,
       l.price_tzs, l.unit, l.price_negotiable, l.weight_per_unit_kg, l.harvest_date, l.farmer_id,
       f.full_name as farmer_name, f.farmer_code, (f.verified_at is not null) as farmer_verified,
       rg.name as region_name, d.name as district_name
from public.request_matches m
join public.produce_listings l on l.id = m.listing_id
join public.farmers f on f.id = l.farmer_id
left join public.regions rg on rg.id = l.region_id
left join public.districts d on d.id = l.district_id
where exists (select 1 from public.purchase_requests q where q.id = m.request_id
                and (q.buyer_id = auth.uid() or (not public.is_buyer() and public.permission_scope('purchase_requests', 'view') = 'all')));

-- Farmers who have produce on offer, for Find Suppliers and Saved Suppliers.
create view public.suppliers_list as
select f.id, f.id as farmer_id, f.full_name as farmer_name, f.farmer_code, (f.verified_at is not null) as farmer_verified,
       r.name as region_name, d.name as district_name, f.region_id,
       count(l.id)::int as listing_count,
       coalesce(sum(public.listing_available_kg(l.id)), 0) as available_kg,
       array_agg(distinct l.crop) filter (where l.id is not null) as crops,
       max(l.created_at) as last_listed_at,
       exists (select 1 from public.saved_suppliers s where s.buyer_id = auth.uid() and s.farmer_id = f.id) as saved
from public.farmers f
left join public.produce_listings l on l.farmer_id = f.id and l.status = 'published' and l.deleted_at is null
left join public.regions r on r.id = f.region_id
left join public.districts d on d.id = f.district_id
where f.deleted_at is null and public.has_permission('produce_listings', 'view')
  and (exists (select 1 from public.produce_listings x where x.farmer_id = f.id and x.status = 'published' and x.deleted_at is null)
       or exists (select 1 from public.saved_suppliers s where s.buyer_id = auth.uid() and s.farmer_id = f.id))
group by f.id, r.name, d.name;

revoke all on public.produce_listings_list, public.produce_inquiries_list, public.produce_orders_list,
              public.purchase_requests_list, public.request_matches_list, public.suppliers_list from anon;
grant select on public.produce_listings_list, public.produce_inquiries_list, public.produce_orders_list,
                public.purchase_requests_list, public.request_matches_list, public.suppliers_list to authenticated;

------------------------------------------------------------------------------
-- Buyer dashboard. Supply figures cover the whole marketplace; order and
-- procurement figures are the signed-in buyer's own.
------------------------------------------------------------------------------
create or replace function public.buyer_dashboard()
returns jsonb language sql stable security definer set search_path = public as $$
  with live as (
    select l.id, l.region_id, public.listing_available_kg(l.id) as kg
    from public.produce_listings l
    where l.status = 'published' and l.deleted_at is null
  )
  select case when not public.has_permission('produce_listings', 'view') then null else jsonb_build_object(
    'listings', (select count(*) from live where kg > 0),
    'available_kg', (select coalesce(sum(kg), 0) from live where kg > 0),
    'verified_farmers', (select count(*) from public.farmers where verified_at is not null and deleted_at is null),
    'regions', (select count(distinct region_id) from live where kg > 0 and region_id is not null),
    'open_requests', (select count(*) from public.purchase_requests where buyer_id = auth.uid() and status = 'open' and deleted_at is null),
    'orders_in_progress', (select count(*) from public.produce_orders where buyer_id = auth.uid() and status in ('confirmed', 'in_transit', 'delivered')),
    'completed', (select count(*) from public.produce_orders where buyer_id = auth.uid() and status = 'completed'),
    'procurement_tzs', (select coalesce(sum(total_tzs), 0) from public.produce_orders where buyer_id = auth.uid() and status = 'completed')
  ) end;
$$;
revoke all on function public.buyer_dashboard() from public, anon;
grant execute on function public.buyer_dashboard() to authenticated;
