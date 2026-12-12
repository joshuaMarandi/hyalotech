-- Phase 5: price references (FR-FIN-07) and the marketplace (FR-FIN-08).
--
-- Dealers are shops run by a user with the Agro-dealer role ("own" means the
-- shop's owner). Farmers browse active dealers and their products, find the
-- nearest ones and place orders. Orders are placed through place_order(),
-- which takes prices from the catalogue, and move through placed, accepted,
-- prepared and completed. Payment is recorded by hand (method and status).

-- "own" for records that belong to a user directly (a shop, an institution).
create or replace function public.scope_allows_owner(p_scope text, p_owner uuid, p_region_id smallint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_scope
    when 'all' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'assigned' then p_owner is not null and p_owner = auth.uid()
    when 'own' then p_owner is not null and p_owner = auth.uid()
    else false
  end;
$$;

------------------------------------------------------------------------------
-- Price references
create table public.price_references (
  id                    uuid primary key default gen_random_uuid(),
  kind                  text not null check (kind in ('fertilizer', 'pesticide', 'seed', 'other')),
  name                  text not null check (length(trim(name)) between 2 and 120),
  fertilizer_product_id uuid references public.fertilizer_products (id) on delete set null,
  pesticide_id          uuid references public.pesticides (id) on delete set null,
  pack_size             numeric(10, 3) not null check (pack_size > 0),
  pack_unit             text not null check (pack_unit in ('kg', 'g', 'l', 'ml', 'pieces')),
  price_tzs             numeric(14, 2) not null check (price_tzs >= 0),
  -- Empty means the price applies everywhere.
  region_id             smallint references public.regions (id),
  effective_from        date not null,
  effective_to          date,
  source                text check (source is null or length(source) <= 120),
  notes                 text check (notes is null or length(notes) <= 500),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid references auth.users (id) default auth.uid(),
  deleted_at            timestamptz,
  check (effective_to is null or effective_to >= effective_from)
);

create index price_references_name_idx on public.price_references (kind, name, effective_from desc);

------------------------------------------------------------------------------
-- Agro-dealers
create sequence public.dealer_code_seq;

create table public.agro_dealers (
  id                uuid primary key default gen_random_uuid(),
  dealer_code       text not null unique,
  business_name     text not null check (length(trim(business_name)) between 2 and 120),
  owner_profile_id  uuid references public.profiles (id),
  contact_name      text check (contact_name is null or length(contact_name) <= 120),
  phone             text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  email             citext,
  licence_no        text check (licence_no is null or length(licence_no) <= 60),
  region_id         smallint references public.regions (id),
  district_id       integer references public.districts (id),
  address           text check (address is null or length(address) <= 200),
  lat               numeric(9, 6) check (lat between -12.5 and -0.5),
  lng               numeric(9, 6) check (lng between 29 and 41),
  delivers          boolean not null default false,
  status            text not null default 'active' check (status in ('pending', 'active', 'suspended')),
  notes             text check (notes is null or length(notes) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references auth.users (id) default auth.uid(),
  deleted_at        timestamptz,
  check ((lat is null) = (lng is null))
);

create index agro_dealers_owner_idx on public.agro_dealers (owner_profile_id);
create index agro_dealers_region_idx on public.agro_dealers (region_id) where deleted_at is null;

create or replace function public.agro_dealer_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.dealer_code := 'HF-D-' || lpad(nextval('public.dealer_code_seq')::text, 6, '0');
  else
    new.dealer_code := old.dealer_code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.district_id is not null then
    select region_id into new.region_id from public.districts where id = new.district_id;
  end if;
  if new.owner_profile_id is not null and (tg_op = 'INSERT' or new.owner_profile_id is distinct from old.owner_profile_id) and not exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role_id
    where p.id = new.owner_profile_id and r.key = 'agro_dealer' and p.deleted_at is null
  ) then
    raise exception 'The owner must be a user with the Agro-dealer role' using errcode = '22023';
  end if;
  -- The owner may not move their shop to someone else or change its status.
  if tg_op = 'UPDATE' and auth.uid() is not null and public.permission_scope('agro_dealers', 'edit') <> 'all'
     and (new.owner_profile_id is distinct from old.owner_profile_id or new.status is distinct from old.status
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Only an administrator can change the owner or status of a shop' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger agro_dealers_prepare before insert or update on public.agro_dealers
  for each row execute function public.agro_dealer_prepare();

create or replace function public.can_access_dealer(p_dealer_id uuid, p_action text, p_module text default 'agro_dealers')
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.scope_allows_owner(public.permission_scope(p_module, p_action), d.owner_profile_id, d.region_id)
       and (d.status = 'active' or d.owner_profile_id = auth.uid() or public.permission_scope('agro_dealers', 'edit') = 'all')
    from public.agro_dealers d where d.id = p_dealer_id and d.deleted_at is null
  ), false);
$$;

------------------------------------------------------------------------------
-- Dealer products
create table public.dealer_products (
  id                    uuid primary key default gen_random_uuid(),
  dealer_id             uuid not null references public.agro_dealers (id),
  name                  text not null check (length(trim(name)) between 2 and 120),
  category              text not null check (category in ('fertilizer', 'seed', 'pesticide', 'equipment', 'animal_feed', 'other')),
  fertilizer_product_id uuid references public.fertilizer_products (id) on delete set null,
  pesticide_id          uuid references public.pesticides (id) on delete set null,
  pack_size             numeric(10, 3) check (pack_size is null or pack_size > 0),
  pack_unit             text check (pack_unit is null or pack_unit in ('kg', 'g', 'l', 'ml', 'pieces')),
  price_tzs             numeric(14, 2) not null check (price_tzs >= 0),
  in_stock              boolean not null default true,
  description           text check (description is null or length(description) <= 1000),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid references auth.users (id) default auth.uid(),
  deleted_at            timestamptz,
  check ((pack_size is null) = (pack_unit is null))
);

create index dealer_products_dealer_idx on public.dealer_products (dealer_id) where deleted_at is null;
create index dealer_products_category_idx on public.dealer_products (category) where deleted_at is null;

------------------------------------------------------------------------------
-- Orders
create sequence public.order_code_seq;

create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  client_uuid     uuid unique,
  order_code      text not null unique,
  farmer_id       uuid not null references public.farmers (id),
  dealer_id       uuid not null references public.agro_dealers (id),
  status          text not null default 'placed' check (status in (
                    'placed', 'accepted', 'prepared', 'completed', 'rejected', 'cancelled')),
  fulfilment      text not null default 'pickup' check (fulfilment in ('pickup', 'delivery')),
  payment_method  text not null default 'cash' check (payment_method in ('cash', 'mobile_money', 'bank', 'credit')),
  payment_status  text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid')),
  total_tzs       numeric(16, 2) not null default 0,
  farmer_notes    text check (farmer_notes is null or length(farmer_notes) <= 500),
  dealer_notes    text check (dealer_notes is null or length(dealer_notes) <= 500),
  placed_at       timestamptz not null default now(),
  accepted_at     timestamptz,
  prepared_at     timestamptz,
  completed_at    timestamptz,
  closed_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) default auth.uid()
);

create index orders_farmer_idx on public.orders (farmer_id, placed_at desc);
create index orders_dealer_idx on public.orders (dealer_id, placed_at desc);
create index orders_status_idx on public.orders (status);

create table public.order_items (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete cascade,
  product_id      uuid references public.dealer_products (id) on delete set null,
  name            text not null,
  pack_size       numeric(10, 3),
  pack_unit       text,
  quantity        numeric(10, 2) not null check (quantity > 0),
  unit_price_tzs  numeric(14, 2) not null check (unit_price_tzs >= 0),
  line_total_tzs  numeric(16, 2) generated always as (round(quantity * unit_price_tzs, 2)) stored
);

create index order_items_order_idx on public.order_items (order_id);

-- The dealer side: the user owns the order's shop and the role reaches its own orders.
create or replace function public.is_order_dealer(p_dealer_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.agro_dealers d
    where d.id = p_dealer_id and d.owner_profile_id = auth.uid()
  ) and public.permission_scope('orders', p_action) in ('own', 'assigned');
$$;

create or replace function public.can_access_order(p_order_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(o.farmer_id, p_action, 'orders') or public.is_order_dealer(o.dealer_id, p_action)
    from public.orders o where o.id = p_order_id
  ), false);
$$;

-- Status moves and who may make them. The farmer side cancels through
-- cancel_order(); everything else is the dealer or an administrator.
create or replace function public.order_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.order_code := 'HF-O-' || lpad(nextval('public.order_code_seq')::text, 6, '0');
    new.status := 'placed';
    new.placed_at := now();
    return new;
  end if;

  new.order_code := old.order_code;
  new.farmer_id := old.farmer_id;
  new.dealer_id := old.dealer_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.placed_at := old.placed_at;
  if coalesce(current_setting('hyalotech.order_total', true), '') <> 'on' then
    new.total_tzs := old.total_tzs;
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'placed' and new.status in ('accepted', 'rejected', 'cancelled'))
      or (old.status = 'accepted' and new.status in ('prepared', 'cancelled'))
      or (old.status = 'prepared' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'An order cannot move from % to %', old.status, new.status using errcode = '22023';
    end if;
    case new.status
      when 'accepted' then new.accepted_at := now();
      when 'prepared' then new.prepared_at := now();
      when 'completed' then new.completed_at := now(); new.closed_at := now();
      else new.closed_at := now();
    end case;
  end if;
  return new;
end;
$$;

create trigger orders_prepare before insert or update on public.orders
  for each row execute function public.order_prepare();

create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- Places an order with prices taken from the catalogue.
-- p_items: [{"product_id": "...", "quantity": 2}, ...]
create or replace function public.place_order(
  p_farmer_id uuid, p_dealer_id uuid, p_items jsonb,
  p_payment_method text default 'cash', p_fulfilment text default 'pickup', p_notes text default null,
  p_client_uuid uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_item jsonb;
  v_product public.dealer_products;
  v_total numeric := 0;
begin
  if p_client_uuid is not null then
    select id into v_order from public.orders where client_uuid = p_client_uuid;
    if v_order is not null then
      return v_order;
    end if;
  end if;
  if not public.can_access_farmer(p_farmer_id, 'create', 'orders') then
    raise exception 'Not allowed to order for this farmer' using errcode = '42501';
  end if;
  if not exists (select 1 from public.agro_dealers where id = p_dealer_id and status = 'active' and deleted_at is null) then
    raise exception 'The dealer is not available' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'An order needs between 1 and 50 items' using errcode = '22023';
  end if;

  insert into public.orders (farmer_id, dealer_id, payment_method, fulfilment, farmer_notes, client_uuid)
  values (p_farmer_id, p_dealer_id, p_payment_method, p_fulfilment, nullif(trim(coalesce(p_notes, '')), ''), p_client_uuid)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from public.dealer_products
    where id = public.safe_uuid(v_item ->> 'product_id') and dealer_id = p_dealer_id and deleted_at is null;
    if v_product.id is null then
      raise exception 'A product is not sold by this dealer' using errcode = '22023';
    end if;
    if not v_product.in_stock then
      raise exception '% is out of stock', v_product.name using errcode = '22023';
    end if;
    if coalesce((v_item ->> 'quantity')::numeric, 0) <= 0 then
      raise exception 'Quantities must be above zero' using errcode = '22023';
    end if;
    insert into public.order_items (order_id, product_id, name, pack_size, pack_unit, quantity, unit_price_tzs)
    values (v_order, v_product.id, v_product.name, v_product.pack_size, v_product.pack_unit,
            (v_item ->> 'quantity')::numeric, v_product.price_tzs);
    v_total := v_total + round((v_item ->> 'quantity')::numeric * v_product.price_tzs, 2);
  end loop;

  perform set_config('hyalotech.order_total', 'on', true);
  update public.orders set total_tzs = v_total where id = v_order;
  perform set_config('hyalotech.order_total', '', true);
  return v_order;
end;
$$;

-- The farmer side may cancel an order the dealer has not prepared yet.
create or replace function public.cancel_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.orders;
begin
  select * into v_o from public.orders where id = p_order_id;
  if v_o.id is null or not public.can_access_farmer(v_o.farmer_id, 'create', 'orders') then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_o.status not in ('placed', 'accepted') then
    raise exception 'This order can no longer be cancelled' using errcode = '22023';
  end if;
  update public.orders set status = 'cancelled' where id = p_order_id;
end;
$$;

grant execute on function public.place_order(uuid, uuid, jsonb, text, text, text, uuid) to authenticated;
grant execute on function public.cancel_order(uuid) to authenticated;

------------------------------------------------------------------------------
-- Policies
alter table public.price_references enable row level security;
alter table public.agro_dealers enable row level security;
alter table public.dealer_products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy price_references_select on public.price_references for select to authenticated
  using ((deleted_at is null and public.permission_scope('price_references', 'view') in ('all', 'region', 'own', 'assigned'))
         or (deleted_at is not null and public.permission_scope('price_references', 'delete') = 'all'));
create policy price_references_insert on public.price_references for insert to authenticated
  with check (public.permission_scope('price_references', 'create') = 'all');
create policy price_references_update on public.price_references for update to authenticated
  using (public.permission_scope('price_references', 'edit') = 'all' or public.permission_scope('price_references', 'delete') = 'all')
  with check (public.permission_scope('price_references', 'edit') = 'all' or public.permission_scope('price_references', 'delete') = 'all');

create policy agro_dealers_select on public.agro_dealers for select to authenticated
  using ((deleted_at is null and public.scope_allows_owner(public.permission_scope('agro_dealers', 'view'), owner_profile_id, region_id)
          and (status = 'active' or owner_profile_id = auth.uid() or public.permission_scope('agro_dealers', 'edit') = 'all'))
         or (deleted_at is not null and public.permission_scope('agro_dealers', 'delete') = 'all'));
create policy agro_dealers_insert on public.agro_dealers for insert to authenticated
  with check (public.permission_scope('agro_dealers', 'create') = 'all');
create policy agro_dealers_update on public.agro_dealers for update to authenticated
  using (public.scope_allows_owner(public.permission_scope('agro_dealers', 'edit'), owner_profile_id, region_id)
         or public.permission_scope('agro_dealers', 'delete') = 'all')
  with check (public.scope_allows_owner(public.permission_scope('agro_dealers', 'edit'), owner_profile_id, region_id)
              or public.permission_scope('agro_dealers', 'delete') = 'all');

create policy dealer_products_select on public.dealer_products for select to authenticated
  using ((deleted_at is null and public.can_access_dealer(dealer_id, 'view', 'dealer_products'))
         or (deleted_at is not null and public.permission_scope('dealer_products', 'delete') = 'all'));
create policy dealer_products_insert on public.dealer_products for insert to authenticated
  with check (public.can_access_dealer(dealer_id, 'create', 'dealer_products'));
create policy dealer_products_update on public.dealer_products for update to authenticated
  using (public.can_access_dealer(dealer_id, 'edit', 'dealer_products') or public.can_access_dealer(dealer_id, 'delete', 'dealer_products'))
  with check (public.can_access_dealer(dealer_id, 'edit', 'dealer_products') or public.can_access_dealer(dealer_id, 'delete', 'dealer_products'));

create policy orders_select on public.orders for select to authenticated
  using (public.can_access_farmer(farmer_id, 'view', 'orders') or public.is_order_dealer(dealer_id, 'view'));
create policy orders_update on public.orders for update to authenticated
  using (public.permission_scope('orders', 'edit') = 'all' or public.is_order_dealer(dealer_id, 'edit'))
  with check (public.permission_scope('orders', 'edit') = 'all' or public.is_order_dealer(dealer_id, 'edit'));

create policy order_items_select on public.order_items for select to authenticated
  using (public.can_access_order(order_id, 'view'));

grant select, insert, update on public.price_references, public.agro_dealers, public.dealer_products to authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;

do $$
declare t text;
begin
  foreach t in array array['price_references', 'agro_dealers', 'dealer_products', 'orders', 'order_items'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
  foreach t in array array['price_references', 'agro_dealers', 'dealer_products'] loop
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s
                      for each row execute function public.set_updated_at()', t);
  end loop;
end
$$;

------------------------------------------------------------------------------
-- Views
create view public.price_references_list with (security_invoker = true) as
select p.*, r.name as region_name,
       (p.effective_from <= current_date and (p.effective_to is null or p.effective_to >= current_date)) as is_current,
       round(p.price_tzs / p.pack_size, 2) as price_per_unit_tzs
from public.price_references p
left join public.regions r on r.id = p.region_id;

create view public.agro_dealers_list with (security_invoker = true) as
select d.*, r.name as region_name, di.name as district_name, pr.full_name as owner_name,
       (select count(*)::integer from public.dealer_products dp where dp.dealer_id = d.id and dp.deleted_at is null) as product_count
from public.agro_dealers d
left join public.regions r on r.id = d.region_id
left join public.districts di on di.id = d.district_id
left join public.profiles pr on pr.id = d.owner_profile_id;

create view public.dealer_products_list with (security_invoker = true) as
select p.*, d.dealer_code, d.business_name as dealer_name, d.region_id, r.name as region_name, d.status as dealer_status
from public.dealer_products p
join public.agro_dealers d on d.id = p.dealer_id
left join public.regions r on r.id = d.region_id;

-- Dealers reach orders without reading farmer records, so this view runs as
-- its owner and repeats the select policy.
create view public.orders_list as
select o.*, f.farmer_code, f.full_name as farmer_name, f.phone as farmer_phone, f.region_id,
       r.name as region_name, d.dealer_code, d.business_name as dealer_name, d.phone as dealer_phone,
       (select count(*)::integer from public.order_items i where i.order_id = o.id) as item_count
from public.orders o
join public.farmers f on f.id = o.farmer_id
join public.agro_dealers d on d.id = o.dealer_id
left join public.regions r on r.id = f.region_id
where public.can_access_farmer(o.farmer_id, 'view', 'orders') or public.is_order_dealer(o.dealer_id, 'view');

revoke all on public.orders_list from anon;
grant select on public.price_references_list, public.agro_dealers_list, public.dealer_products_list, public.orders_list to authenticated;

-- Active dealers that the user can see, nearest first.
create or replace function public.dealers_near(p_lat numeric, p_lng numeric, p_limit integer default 20)
returns table (id uuid, dealer_code text, business_name text, phone text, address text, region_name text,
               lat numeric, lng numeric, delivers boolean, distance_km numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select d.id, d.dealer_code, d.business_name, d.phone, d.address, r.name, d.lat, d.lng, d.delivers,
         round((6371 * 2 * asin(sqrt(
           power(sin(radians(d.lat - p_lat) / 2), 2)
           + cos(radians(p_lat)) * cos(radians(d.lat)) * power(sin(radians(d.lng - p_lng) / 2), 2))))::numeric, 1)
  from public.agro_dealers d
  left join public.regions r on r.id = d.region_id
  where d.lat is not null and d.status = 'active' and d.deleted_at is null
  order by 10
  limit least(greatest(p_limit, 1), 100);
$$;

grant execute on function public.dealers_near(numeric, numeric, integer) to authenticated;
