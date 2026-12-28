-- Farm activities are the one place costs and harvests are recorded (client change list, section 7).
--  * Cost lines of an activity ARE farm_expenses rows (activity_id), so Expenses, totals and P&L
--    keep reading farm_expenses and nothing is typed twice. save_activity_costs() writes them.
--  * A harvesting activity with a quantity keeps one harvests row (activity_id) in step.
--  * New activity type "general_expense" for costs that are not field work (rent, phone, fees).
--  * Archiving an activity archives its expenses and its harvest. Existing records are untouched.

alter table public.farm_activities drop constraint if exists farm_activities_activity_type_check;
alter table public.farm_activities add constraint farm_activities_activity_type_check check (activity_type in (
  'land_preparation', 'planting', 'weeding', 'fertilizer', 'foliar', 'spraying', 'irrigation', 'harvesting',
  'general_expense', 'other'));

alter table public.farm_activities
  add column harvest_quantity           numeric(12, 2) check (harvest_quantity is null or harvest_quantity > 0),
  add column harvest_unit               text check (harvest_unit is null or harvest_unit in ('kg', 'bags', 'tonnes', 'crates', 'bunches', 'pieces', 'litres')),
  add column harvest_weight_per_unit_kg numeric(10, 3) check (harvest_weight_per_unit_kg is null or (harvest_weight_per_unit_kg > 0 and harvest_weight_per_unit_kg <= 5000)),
  add column harvest_grade              text check (harvest_grade is null or length(harvest_grade) <= 40),
  add constraint farm_activities_harvest_pair check ((harvest_quantity is null) = (harvest_unit is null)),
  add constraint farm_activities_harvest_type check (harvest_quantity is null or activity_type = 'harvesting');

alter table public.farm_expenses add column activity_id uuid references public.farm_activities (id);
create index farm_expenses_activity_idx on public.farm_expenses (activity_id) where activity_id is not null;
alter table public.harvests add column activity_id uuid unique references public.farm_activities (id);

------------------------------------------------------------------------------
-- An expense that belongs to an activity follows the activity's farm, plot, crop and date.
------------------------------------------------------------------------------
create or replace function public.farm_expenses_from_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.farm_activities;
begin
  if new.activity_id is null then
    return new;
  end if;
  select * into a from public.farm_activities where id = new.activity_id;
  if a.id is null then
    raise exception 'Activity not found' using errcode = 'P0002';
  end if;
  new.farmer_id := a.farmer_id;
  new.farm_id := a.farm_id;
  new.plot_id := a.plot_id;
  new.crop := coalesce(new.crop, a.crop);
  new.spent_on := a.done_on;
  return new;
end;
$$;
-- Runs before farm_expenses_classify (alphabetical), which checks the plot.
create trigger farm_expenses_a_from_activity before insert or update on public.farm_expenses
  for each row execute function public.farm_expenses_from_activity();

------------------------------------------------------------------------------
-- After an activity changes: move its expenses with it, and keep its harvest in step.
------------------------------------------------------------------------------
create or replace function public.farm_activities_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_harvest uuid;
begin
  if tg_op = 'UPDATE' then
    if new.deleted_at is not null and old.deleted_at is null then
      update public.farm_expenses set deleted_at = new.deleted_at where activity_id = new.id and deleted_at is null;
    elsif new.deleted_at is null and old.deleted_at is not null then
      update public.farm_expenses set deleted_at = null where activity_id = new.id and deleted_at = old.deleted_at;
    end if;
    if (new.farm_id, new.plot_id, new.done_on, new.crop) is distinct from (old.farm_id, old.plot_id, old.done_on, old.crop) then
      update public.farm_expenses set activity_id = activity_id where activity_id = new.id;
    end if;
  end if;

  select id into v_harvest from public.harvests where activity_id = new.id;
  if new.activity_type = 'harvesting' and new.harvest_quantity is not null and new.deleted_at is null then
    if v_harvest is null then
      insert into public.harvests (farmer_id, farm_id, plot_id, crop, harvested_on, quantity, unit, weight_per_unit_kg, grade, notes, activity_id, created_by)
      values (new.farmer_id, new.farm_id, new.plot_id, new.crop, new.done_on, new.harvest_quantity, new.harvest_unit,
              new.harvest_weight_per_unit_kg, new.harvest_grade, new.notes, new.id, new.created_by);
    else
      update public.harvests set farmer_id = new.farmer_id, farm_id = new.farm_id, plot_id = new.plot_id, crop = new.crop,
             harvested_on = new.done_on, quantity = new.harvest_quantity, unit = new.harvest_unit,
             weight_per_unit_kg = new.harvest_weight_per_unit_kg, grade = new.harvest_grade, deleted_at = null
       where id = v_harvest;
    end if;
  elsif v_harvest is not null then
    -- The stock guard refuses this when the harvest already has sales.
    update public.harvests set deleted_at = coalesce(new.deleted_at, now()) where id = v_harvest and deleted_at is null;
  end if;
  return null;
end;
$$;
create trigger farm_activities_sync after insert or update on public.farm_activities
  for each row execute function public.farm_activities_sync();

------------------------------------------------------------------------------
-- Cost lines of an activity in one call: [{id?, category_code, subcategory_id?, description?, amount_tzs, quantity?, quantity_unit?}]
-- Lines left out are archived, never deleted.
------------------------------------------------------------------------------
create or replace function public.save_activity_costs(p_activity_id uuid, p_lines jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  l jsonb;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_count integer := 0;
begin
  -- The person must be able to change the activity and record expenses for its farmer.
  if not (public.can_access_activity(p_activity_id, 'edit') or public.can_access_activity(p_activity_id, 'create'))
     or not exists (select 1 from public.farm_activities a where a.id = p_activity_id
                     and (public.can_access_farmer(a.farmer_id, 'create', 'expenses') or public.can_access_farmer(a.farmer_id, 'edit', 'expenses'))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' or jsonb_array_length(coalesce(p_lines, '[]')) > 30 then
    raise exception 'Up to 30 cost lines' using errcode = '22023';
  end if;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    if coalesce(nullif(l ->> 'amount_tzs', '')::numeric, 0) <= 0 then
      raise exception 'Every cost needs an amount above 0' using errcode = '22023';
    end if;
    v_id := nullif(l ->> 'id', '')::uuid;
    if v_id is not null and exists (select 1 from public.farm_expenses where id = v_id and activity_id = p_activity_id) then
      update public.farm_expenses set
        category_code = nullif(l ->> 'category_code', ''),
        subcategory_id = nullif(l ->> 'subcategory_id', '')::uuid,
        description = nullif(left(l ->> 'description', 200), ''),
        amount_tzs = (l ->> 'amount_tzs')::numeric,
        quantity = nullif(l ->> 'quantity', '')::numeric,
        quantity_unit = nullif(l ->> 'quantity_unit', ''),
        category = null,
        deleted_at = null
      where id = v_id;
    else
      insert into public.farm_expenses (activity_id, farmer_id, spent_on, category_code, subcategory_id, description, amount_tzs, quantity, quantity_unit)
      values (p_activity_id, (select farmer_id from public.farm_activities where id = p_activity_id), current_date,
              nullif(l ->> 'category_code', ''), nullif(l ->> 'subcategory_id', '')::uuid,
              nullif(left(l ->> 'description', 200), ''), (l ->> 'amount_tzs')::numeric,
              nullif(l ->> 'quantity', '')::numeric, nullif(l ->> 'quantity_unit', ''))
      returning id into v_id;
    end if;
    v_ids := v_ids || v_id;
    v_count := v_count + 1;
  end loop;
  update public.farm_expenses set deleted_at = now()
   where activity_id = p_activity_id and deleted_at is null and not (id = any (v_ids));
  return v_count;
end;
$$;
revoke all on function public.save_activity_costs(uuid, jsonb) from public, anon;
grant execute on function public.save_activity_costs(uuid, jsonb) to authenticated;

------------------------------------------------------------------------------
-- Activity list with its cost total and harvest.
------------------------------------------------------------------------------
create or replace view public.farm_activities_list with (security_invoker = true) as
select
  a.id, a.client_uuid, a.farm_id, a.farmer_id, a.activity_type, a.done_on, a.crop,
  a.recommendation_id, a.calendar_entry_id, a.product, a.quantity, a.unit, a.area_ha,
  a.labour_days, a.notes, a.created_at, a.updated_at, a.created_by, a.deleted_at,
  fp.farm_code, fp.name as farm_name,
  f.farmer_code, f.full_name as farmer_name, f.region_id,
  r.name as region_name,
  c.name_en as crop_name_en, c.name_sw as crop_name_sw,
  rec.rec_code,
  cal.activity as calendar_activity, cal.due_on as calendar_due_on,
  (select count(*)::integer from public.farm_activity_photos ph where ph.activity_id = a.id) as photo_count,
  a.plot_id, pl.name as plot_name, coalesce(pl.is_whole_farm, true) as plot_is_whole_farm,
  coalesce(pl.area_ha, case when pl.id is null or pl.is_whole_farm then coalesce(fp.boundary_area_ha, fp.size_ha) end) as plot_size_ha,
  a.labour_workers,
  (select coalesce(sum(e.amount_tzs), 0) from public.farm_expenses e where e.activity_id = a.id and e.deleted_at is null) as cost_tzs,
  a.harvest_quantity, a.harvest_unit, a.harvest_weight_per_unit_kg, a.harvest_grade
from public.farm_activities a
join public.farm_plots fp on fp.id = a.farm_id
join public.farmers f on f.id = a.farmer_id
left join public.plots pl on pl.id = a.plot_id
left join public.regions r on r.id = f.region_id
left join public.crops c on c.code = a.crop
left join public.recommendations rec on rec.id = a.recommendation_id
left join public.application_calendar cal on cal.id = a.calendar_entry_id;

------------------------------------------------------------------------------
-- Lists show where a cost or a harvest came from (the views list e.* / h.*, so they are rebuilt).
------------------------------------------------------------------------------
drop view public.farm_expenses_list;
create view public.farm_expenses_list with (security_invoker = true) as
select e.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name,
       c.name_en as category_name_en, c.name_sw as category_name_sw,
       s.name_en as subcategory_name_en, s.name_sw as subcategory_name_sw,
       i.name as item_name,
       p.name as plot_name, p.is_whole_farm as plot_is_whole_farm, p.area_ha as plot_area_ha,
       (select count(*)::integer from public.farm_expense_receipts x where x.expense_id = e.id) as receipt_count,
       act.activity_type
from public.farm_expenses e
join public.farmers f on f.id = e.farmer_id
left join public.farm_plots fp on fp.id = e.farm_id
left join public.regions r on r.id = f.region_id
left join public.expense_categories c on c.code = e.category_code
left join public.expense_subcategories s on s.id = e.subcategory_id
left join public.expense_items i on i.id = e.item_id
left join public.plots p on p.id = e.plot_id
left join public.farm_activities act on act.id = e.activity_id;
revoke all on public.farm_expenses_list from anon;
grant select on public.farm_expenses_list to authenticated;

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
revoke all on public.harvests_list from anon;
grant select on public.harvests_list to authenticated;

------------------------------------------------------------------------------
-- A harvest edited on the Harvests page writes back to its activity, so the two never differ.
------------------------------------------------------------------------------
create or replace function public.harvests_to_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.activity_id is null or pg_trigger_depth() > 1 then
    return null;
  end if;
  if new.deleted_at is not null and old.deleted_at is null then
    update public.farm_activities set harvest_quantity = null, harvest_unit = null, harvest_weight_per_unit_kg = null, harvest_grade = null
     where id = new.activity_id;
  elsif (new.quantity, new.unit, new.weight_per_unit_kg, new.grade, new.harvested_on)
        is distinct from (old.quantity, old.unit, old.weight_per_unit_kg, old.grade, old.harvested_on) then
    update public.farm_activities set harvest_quantity = new.quantity, harvest_unit = new.unit,
           harvest_weight_per_unit_kg = new.weight_per_unit_kg, harvest_grade = new.grade, done_on = new.harvested_on
     where id = new.activity_id;
  end if;
  return null;
end;
$$;
create trigger harvests_to_activity after update on public.harvests
  for each row execute function public.harvests_to_activity();
