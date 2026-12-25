-- Part 4: harvest batches with remaining stock, and sales that draw from one
-- or more batches.
--
-- Every harvest is a batch. Its quantity is kept in the entered unit and in
-- kg; units other than kg and tonnes need a weight per unit (a 90 kg bag).
-- A sale is split over batches in sale_allocations (kg). Remaining stock of a
-- batch = its kg minus the allocations of sales that are not cancelled.
--
-- Overselling is refused in the database: every change to allocations locks
-- the batch rows and checks the totals, so two sales saved at the same time
-- cannot both take the last bags. A batch with live sales cannot be archived
-- or reduced below what was sold. Cancelling a sale (deleted_at) gives its
-- stock back; the audit log keeps the history.
--
-- Harvests in bags or crates saved before this change have no weight. They
-- are listed as "weight needed" and cannot be sold from until a weight is set.

alter table public.harvests
  add column plot_id            uuid references public.plots (id),
  add column variety            text check (variety is null or length(variety) <= 80),
  add column weight_per_unit_kg numeric(10, 3) check (weight_per_unit_kg is null or (weight_per_unit_kg > 0 and weight_per_unit_kg <= 5000)),
  add column quantity_kg        numeric(14, 3) generated always as (
    case unit when 'kg' then quantity when 'tonnes' then quantity * 1000 else quantity * weight_per_unit_kg end) stored;

alter table public.harvest_sales
  add column plot_id            uuid references public.plots (id),
  add column variety            text check (variety is null or length(variety) <= 80),
  add column weight_per_unit_kg numeric(10, 3) check (weight_per_unit_kg is null or (weight_per_unit_kg > 0 and weight_per_unit_kg <= 5000)),
  add column quantity_kg        numeric(14, 3) generated always as (
    case unit when 'kg' then quantity when 'tonnes' then quantity * 1000 else quantity * weight_per_unit_kg end) stored,
  add column payment_status     text not null default 'paid' check (payment_status in ('paid', 'partial', 'unpaid')),
  add column amount_paid_tzs    numeric(16, 2) check (amount_paid_tzs is null or amount_paid_tzs >= 0),
  add column sale_point         text check (sale_point is null or sale_point in ('farm', 'market')),
  add column market             text check (market is null or length(market) <= 120),
  add column sale_type          text check (sale_type is null or sale_type in ('wholesale', 'retail'));

-- Paid sales are paid in full; partial needs an amount below the total.
create or replace function public.harvest_sales_payment()
returns trigger
language plpgsql
as $$
begin
  if new.payment_status = 'paid' then
    new.amount_paid_tzs := round(new.quantity * new.unit_price_tzs, 2);
  elsif new.payment_status = 'unpaid' then
    new.amount_paid_tzs := 0;
  elsif new.amount_paid_tzs is null or new.amount_paid_tzs <= 0
        or new.amount_paid_tzs >= round(new.quantity * new.unit_price_tzs, 2) then
    raise exception 'A partial payment must be more than 0 and less than the total' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger harvest_sales_payment before insert or update on public.harvest_sales
  for each row execute function public.harvest_sales_payment();

-- Existing sales were recorded as paid; the trigger above fills the amount.
alter table public.harvest_sales disable trigger user;
update public.harvest_sales set amount_paid_tzs = round(quantity * unit_price_tzs, 2) where amount_paid_tzs is null;
alter table public.harvest_sales enable trigger user;

-- A plot must be on the record's farm (harvests and sales).
create or replace function public.finance_plot_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.plot_id is not null and (new.farm_id is null or not exists (
       select 1 from public.plots where id = new.plot_id and farm_id = new.farm_id and deleted_at is null)) then
    raise exception 'The plot is not on this farm' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger harvests_plot_check before insert or update on public.harvests
  for each row execute function public.finance_plot_check();
create trigger harvest_sales_plot_check before insert or update on public.harvest_sales
  for each row execute function public.finance_plot_check();

------------------------------------------------------------------------------
-- Allocations
create table public.sale_allocations (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references public.harvest_sales (id) on delete cascade,
  harvest_id   uuid not null references public.harvests (id),
  quantity_kg  numeric(14, 3) not null check (quantity_kg > 0),
  created_at   timestamptz not null default now(),
  unique (sale_id, harvest_id)
);
create index sale_allocations_harvest_idx on public.sale_allocations (harvest_id);

-- kg of a batch taken by sales that are not cancelled.
create or replace function public.harvest_allocated_kg(p_harvest uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(a.quantity_kg), 0)
  from public.sale_allocations a
  join public.harvest_sales s on s.id = a.sale_id
  where a.harvest_id = p_harvest and s.deleted_at is null;
$$;

-- Locks a batch and refuses the change when sales take more than it holds.
create or replace function public.harvest_check_stock(p_harvest uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.harvests;
  v_taken numeric;
begin
  select * into v_h from public.harvests where id = p_harvest for update;
  v_taken := public.harvest_allocated_kg(p_harvest);
  if v_taken = 0 then
    return;
  end if;
  if v_h.deleted_at is not null then
    raise exception 'This harvest has sales and cannot be deleted' using errcode = '23514';
  end if;
  if v_h.quantity_kg is null then
    raise exception 'Set the weight per unit of this harvest before selling from it' using errcode = '23514';
  end if;
  if v_taken > v_h.quantity_kg + 0.0005 then
    raise exception 'Not enough stock in the harvest of %: it holds % kg and sales would take % kg',
      to_char(v_h.harvested_on, 'DD Mon YYYY'), round(v_h.quantity_kg, 1), round(v_taken, 1)
      using errcode = '23514';
  end if;
end;
$$;

create or replace function public.sale_allocations_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.harvest_sales;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    select * into v_sale from public.harvest_sales where id = new.sale_id;
    if not exists (select 1 from public.harvests h where h.id = new.harvest_id and h.farmer_id = v_sale.farmer_id) then
      raise exception 'A sale can only draw from the same farmer''s harvests' using errcode = '22023';
    end if;
    perform public.harvest_check_stock(new.harvest_id);
  end if;
  if tg_op = 'UPDATE' and old.harvest_id <> new.harvest_id then
    perform public.harvest_check_stock(old.harvest_id);
  end if;
  return null;
end;
$$;
create trigger sale_allocations_check after insert or update on public.sale_allocations
  for each row execute function public.sale_allocations_check();

-- A harvest edit: not below what was sold; not archived while sold from.
create or replace function public.harvests_stock_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quantity_kg is distinct from old.quantity_kg or new.deleted_at is distinct from old.deleted_at
     or new.farmer_id <> old.farmer_id then
    if new.farmer_id <> old.farmer_id and public.harvest_allocated_kg(new.id) > 0 then
      raise exception 'This harvest has sales and cannot move to another farmer' using errcode = '23514';
    end if;
    perform public.harvest_check_stock(new.id);
  end if;
  return null;
end;
$$;
create trigger harvests_stock_guard after update on public.harvests
  for each row execute function public.harvests_stock_guard();

-- Restoring a cancelled sale takes its stock again.
create or replace function public.harvest_sales_stock_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h uuid;
begin
  if old.deleted_at is not null and new.deleted_at is null then
    for v_h in select harvest_id from public.sale_allocations where sale_id = new.id order by harvest_id loop
      perform public.harvest_check_stock(v_h);
    end loop;
  end if;
  return null;
end;
$$;
create trigger harvest_sales_stock_guard after update on public.harvest_sales
  for each row execute function public.harvest_sales_stock_guard();

-- A sale saved with only harvest_id (older screens) draws from that batch.
create or replace function public.harvest_sales_auto_allocate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('hyalo.manual_allocation', true) = 'on' then
    return null;
  end if;
  if new.harvest_id is not null and new.quantity_kg is not null
     and (select quantity_kg from public.harvests where id = new.harvest_id) is not null then
    insert into public.sale_allocations (sale_id, harvest_id, quantity_kg) values (new.id, new.harvest_id, new.quantity_kg);
  end if;
  return null;
end;
$$;
create trigger harvest_sales_auto_allocate after insert on public.harvest_sales
  for each row execute function public.harvest_sales_auto_allocate();

-- A sale in the same unit as its harvest takes the harvest's weight per unit.
create or replace function public.harvest_sale_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.harvests;
begin
  if new.harvest_id is not null then
    select * into v_h from public.harvests where id = new.harvest_id and deleted_at is null;
    if v_h.id is null then
      raise exception 'Harvest not found' using errcode = 'P0002';
    end if;
    new.farm_id := v_h.farm_id;
    new.crop := coalesce(new.crop, v_h.crop);
    new.season := coalesce(nullif(trim(coalesce(new.season, '')), ''), v_h.season);
    new.variety := coalesce(new.variety, v_h.variety);
    if new.unit = v_h.unit and new.weight_per_unit_kg is null then
      new.weight_per_unit_kg := v_h.weight_per_unit_kg;
    end if;
  end if;
  return new;
end;
$$;

alter table public.sale_allocations enable row level security;
create policy sale_allocations_select on public.sale_allocations for select to authenticated
  using (exists (select 1 from public.harvest_sales s where s.id = sale_id));
create policy sale_allocations_insert on public.sale_allocations for insert to authenticated
  with check (exists (select 1 from public.harvest_sales s where s.id = sale_id
                      and (public.can_access_farmer(s.farmer_id, 'create', 'harvests') or public.can_access_farmer(s.farmer_id, 'edit', 'harvests'))));
create policy sale_allocations_delete on public.sale_allocations for delete to authenticated
  using (exists (select 1 from public.harvest_sales s where s.id = sale_id and public.can_access_farmer(s.farmer_id, 'edit', 'harvests')));
grant select, insert, delete on public.sale_allocations to authenticated;
create trigger sale_allocations_audit after insert or update or delete on public.sale_allocations
  for each row execute function public.audit_row_change();

-- Existing sales of a weighed harvest get their allocation (no stock check:
-- history is kept as recorded).
alter table public.sale_allocations disable trigger sale_allocations_check;
insert into public.sale_allocations (sale_id, harvest_id, quantity_kg)
select s.id, s.harvest_id,
       case s.unit when 'kg' then s.quantity when 'tonnes' then s.quantity * 1000
                   else s.quantity * coalesce(s.weight_per_unit_kg, case when s.unit = h.unit then h.weight_per_unit_kg end) end
from public.harvest_sales s
join public.harvests h on h.id = s.harvest_id
where s.deleted_at is null
  and case s.unit when 'kg' then s.quantity when 'tonnes' then s.quantity * 1000
                  else s.quantity * coalesce(s.weight_per_unit_kg, case when s.unit = h.unit then h.weight_per_unit_kg end) end is not null
  and h.quantity_kg is not null;
alter table public.sale_allocations enable trigger sale_allocations_check;

------------------------------------------------------------------------------
-- Saving a sale with its batches in one transaction.
--
-- p_sale: the sale fields (id for an edit). p_allocations: [{harvest_id,
-- quantity_kg}], which must add up to the sale's kg. Empty allocations are
-- allowed only for a sale not tied to recorded harvests.
create or replace function public.save_harvest_sale(p_sale jsonb, p_allocations jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(p_sale ->> 'id', '')::uuid;
  v_sale public.harvest_sales;
  v_total numeric := 0;
  v_a record;
begin
  perform set_config('hyalo.manual_allocation', 'on', true);

  -- Lock the batches in a fixed order so two saves cannot deadlock.
  perform 1 from public.harvests
   where id in (select (e ->> 'harvest_id')::uuid from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) e)
   order by id for update;

  if v_id is null then
    insert into public.harvest_sales (
      farmer_id, farm_id, plot_id, harvest_id, crop, variety, season, sold_on, quantity, unit, weight_per_unit_kg,
      unit_price_tzs, buyer, payment_method, payment_status, amount_paid_tzs, sale_point, market, sale_type, notes)
    values (
      (p_sale ->> 'farmer_id')::uuid, nullif(p_sale ->> 'farm_id', '')::uuid, nullif(p_sale ->> 'plot_id', '')::uuid,
      null, nullif(p_sale ->> 'crop', ''), nullif(p_sale ->> 'variety', ''), nullif(p_sale ->> 'season', ''),
      (p_sale ->> 'sold_on')::date, (p_sale ->> 'quantity')::numeric, p_sale ->> 'unit',
      nullif(p_sale ->> 'weight_per_unit_kg', '')::numeric, (p_sale ->> 'unit_price_tzs')::numeric,
      nullif(p_sale ->> 'buyer', ''), nullif(p_sale ->> 'payment_method', ''), coalesce(p_sale ->> 'payment_status', 'paid'),
      nullif(p_sale ->> 'amount_paid_tzs', '')::numeric, nullif(p_sale ->> 'sale_point', ''), nullif(p_sale ->> 'market', ''),
      nullif(p_sale ->> 'sale_type', ''), nullif(p_sale ->> 'notes', ''))
    returning * into v_sale;
  else
    update public.harvest_sales set
      farm_id = nullif(p_sale ->> 'farm_id', '')::uuid, plot_id = nullif(p_sale ->> 'plot_id', '')::uuid,
      crop = nullif(p_sale ->> 'crop', ''), variety = nullif(p_sale ->> 'variety', ''), season = nullif(p_sale ->> 'season', ''),
      sold_on = (p_sale ->> 'sold_on')::date, quantity = (p_sale ->> 'quantity')::numeric, unit = p_sale ->> 'unit',
      weight_per_unit_kg = nullif(p_sale ->> 'weight_per_unit_kg', '')::numeric,
      unit_price_tzs = (p_sale ->> 'unit_price_tzs')::numeric, buyer = nullif(p_sale ->> 'buyer', ''),
      payment_method = nullif(p_sale ->> 'payment_method', ''), payment_status = coalesce(p_sale ->> 'payment_status', 'paid'),
      amount_paid_tzs = nullif(p_sale ->> 'amount_paid_tzs', '')::numeric, sale_point = nullif(p_sale ->> 'sale_point', ''),
      market = nullif(p_sale ->> 'market', ''), sale_type = nullif(p_sale ->> 'sale_type', ''), notes = nullif(p_sale ->> 'notes', '')
    where id = v_id and deleted_at is null
    returning * into v_sale;
    if v_sale.id is null then
      raise exception 'Sale not found' using errcode = 'P0002';
    end if;
    delete from public.sale_allocations where sale_id = v_id;
  end if;

  for v_a in
    select (e ->> 'harvest_id')::uuid as harvest_id, (e ->> 'quantity_kg')::numeric as kg
    from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) e
  loop
    if v_a.kg is null or v_a.kg <= 0 then
      continue;
    end if;
    insert into public.sale_allocations (sale_id, harvest_id, quantity_kg) values (v_sale.id, v_a.harvest_id, v_a.kg);
    v_total := v_total + v_a.kg;
  end loop;

  if v_total > 0 then
    if v_sale.quantity_kg is null then
      raise exception 'Enter the weight per unit so the sale can be taken from stock' using errcode = '22023';
    end if;
    if abs(v_total - v_sale.quantity_kg) > 0.001 then
      raise exception 'The batches add up to % kg but the sale is % kg', v_total, v_sale.quantity_kg using errcode = '22023';
    end if;
    -- The first batch names the sale's harvest, farm and crop.
    update public.harvest_sales s set harvest_id = a.harvest_id
      from (select harvest_id from public.sale_allocations where sale_id = v_sale.id order by quantity_kg desc limit 1) a
     where s.id = v_sale.id;
  else
    update public.harvest_sales set harvest_id = null where id = v_sale.id and harvest_id is not null;
  end if;

  perform set_config('hyalo.manual_allocation', 'off', true);
  return v_sale.id;
end;
$$;
grant execute on function public.save_harvest_sale(jsonb, jsonb) to authenticated;

-- Unsold batches of a farmer, oldest first: what a new sale can draw from.
create or replace function public.harvest_batches_available(p_farmer uuid, p_crop text default null, p_except_sale uuid default null)
returns table (id uuid, harvested_on date, farm_id uuid, farm_code text, plot_name text, crop text, variety text, grade text,
               unit text, weight_per_unit_kg numeric, quantity_kg numeric, remaining_kg numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select h.id, h.harvested_on, h.farm_id, fp.farm_code, p.name, h.crop, h.variety, h.grade, h.unit, h.weight_per_unit_kg,
         h.quantity_kg,
         h.quantity_kg - coalesce((select sum(a.quantity_kg) from public.sale_allocations a
                                   join public.harvest_sales s on s.id = a.sale_id
                                   where a.harvest_id = h.id and s.deleted_at is null
                                     and (p_except_sale is null or s.id <> p_except_sale)), 0)
  from public.harvests h
  join public.farm_plots fp on fp.id = h.farm_id
  left join public.plots p on p.id = h.plot_id
  where h.farmer_id = p_farmer and h.deleted_at is null and h.quantity_kg is not null
    and (p_crop is null or h.crop = p_crop)
  order by h.harvested_on, h.created_at;
$$;
grant execute on function public.harvest_batches_available(uuid, text, uuid) to authenticated;

------------------------------------------------------------------------------
-- List views, rebuilt with stock figures.
drop view public.harvests_list;
create view public.harvests_list with (security_invoker = true) as
select h.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name, p.name as plot_name, p.is_whole_farm as plot_is_whole_farm,
       coalesce((select sum(s.quantity) from public.harvest_sales s
                 where s.harvest_id = h.id and s.deleted_at is null and s.unit = h.unit), 0) as sold_quantity,
       st.sold_kg,
       case when h.quantity_kg is null then null else h.quantity_kg - st.sold_kg end as remaining_kg,
       st.sold_amount_tzs,
       (h.quantity_kg is null) as needs_weight
from public.harvests h
join public.farmers f on f.id = h.farmer_id
join public.farm_plots fp on fp.id = h.farm_id
left join public.regions r on r.id = f.region_id
left join public.plots p on p.id = h.plot_id
left join lateral (
  select coalesce(sum(a.quantity_kg), 0) as sold_kg,
         coalesce(sum(round(s.quantity * s.unit_price_tzs * a.quantity_kg / nullif(s.quantity_kg, 0), 2)), 0)
           + coalesce((select sum(s2.amount_tzs) from public.harvest_sales s2
                       where s2.harvest_id = h.id and s2.deleted_at is null
                         and not exists (select 1 from public.sale_allocations a2 where a2.sale_id = s2.id)), 0) as sold_amount_tzs
  from public.sale_allocations a
  join public.harvest_sales s on s.id = a.sale_id and s.deleted_at is null
  where a.harvest_id = h.id
) st on true;

drop view public.harvest_sales_list;
create view public.harvest_sales_list with (security_invoker = true) as
select s.*, fp.farm_code, f.farmer_code, f.full_name as farmer_name, f.region_id, r.name as region_name,
       h.harvested_on, p.name as plot_name,
       greatest(s.amount_tzs - coalesce(s.amount_paid_tzs, 0), 0) as amount_owed_tzs,
       (select count(*)::integer from public.sale_allocations a where a.sale_id = s.id) as batch_count
from public.harvest_sales s
join public.farmers f on f.id = s.farmer_id
left join public.farm_plots fp on fp.id = s.farm_id
left join public.harvests h on h.id = s.harvest_id
left join public.regions r on r.id = f.region_id
left join public.plots p on p.id = s.plot_id;

revoke all on public.harvests_list, public.harvest_sales_list from anon;
grant select on public.harvests_list, public.harvest_sales_list to authenticated;

------------------------------------------------------------------------------
-- Cancelling a sale and deleting a harvest. A plain update cannot do this for
-- a farmer: archived rows are hidden from them, so the row would vanish from
-- their own view mid-update. These check the permission, then archive.
create or replace function public.cancel_harvest_sale(p_sale uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
begin
  select farmer_id into v_farmer from public.harvest_sales where id = p_sale and deleted_at is null;
  if v_farmer is null then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;
  if not (public.can_access_farmer(v_farmer, 'delete', 'harvests') or public.can_access_farmer(v_farmer, 'edit', 'harvests')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.harvest_sales set deleted_at = now() where id = p_sale;
end;
$$;

create or replace function public.delete_harvest(p_harvest uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
begin
  select farmer_id into v_farmer from public.harvests where id = p_harvest and deleted_at is null;
  if v_farmer is null then
    raise exception 'Harvest not found' using errcode = 'P0002';
  end if;
  if not public.can_access_farmer(v_farmer, 'delete', 'harvests') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.harvests set deleted_at = now() where id = p_harvest;
end;
$$;

revoke all on function public.cancel_harvest_sale(uuid), public.delete_harvest(uuid) from public, anon;
grant execute on function public.cancel_harvest_sale(uuid), public.delete_harvest(uuid) to authenticated;
