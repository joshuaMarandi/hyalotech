-- Crop targets: how long a crop takes from planting to harvesting, and the
-- yield aimed for per acre. One row per crop, edited with the crop's
-- parameters on Crop requirements (same permissions).
--   * Duration: whole days, min and max.
--   * Yield target per acre, in kg, tonnes or bags (kg by default). kg and
--     tonnes also give kg per acre; bags are compared with harvests recorded
--     in bags.
--   * harvest_vs_target puts each harvest next to the targets: yield per
--     acre and the days from the planting activity to the harvest.

create table public.crop_targets (
  crop               text primary key references public.crops (code) on update cascade,
  duration_min_days  integer check (duration_min_days is null or duration_min_days between 1 and 2000),
  duration_max_days  integer check (duration_max_days is null or duration_max_days between 1 and 2000),
  yield_target       numeric(12, 2) check (yield_target is null or yield_target > 0),
  yield_unit         text not null default 'kg' check (yield_unit in ('kg', 'tonnes', 'bags')),
  yield_target_kg_per_acre numeric(14, 2) generated always as (
    case yield_unit when 'kg' then yield_target when 'tonnes' then yield_target * 1000 end) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references auth.users (id) default auth.uid(),
  check (duration_min_days is null or duration_max_days is null or duration_min_days <= duration_max_days)
);

create trigger crop_targets_set_updated_at before update on public.crop_targets
  for each row execute function public.set_updated_at();
create trigger crop_targets_audit after insert or update or delete on public.crop_targets
  for each row execute function public.audit_row_change();

alter table public.crop_targets enable row level security;
create policy crop_targets_select on public.crop_targets for select to authenticated using (true);
create policy crop_targets_insert on public.crop_targets for insert to authenticated
  with check (public.has_permission('crop_requirements', 'create') or public.has_permission('crop_requirements', 'edit'));
create policy crop_targets_update on public.crop_targets for update to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));
revoke all on public.crop_targets from anon;
grant select, insert, update on public.crop_targets to authenticated;

------------------------------------------------------------------------------
-- The requirements list carries the crop's targets, as numbers and as text
-- for the search.
------------------------------------------------------------------------------
drop view public.crop_requirements_list;
create view public.crop_requirements_list with (security_invoker = true) as
select
  cr.*, sp.name_en as parameter_name_en, sp.name_sw as parameter_name_sw, sp.unit as parameter_unit,
  sp.display_order as parameter_order, sp.category as parameter_category, c.name_en as crop_name_en, c.name_sw as crop_name_sw,
  ct.duration_min_days, ct.duration_max_days, ct.yield_target, ct.yield_unit, ct.yield_target_kg_per_acre,
  case when ct.yield_target is not null then trim(to_char(ct.yield_target, 'FM999999990.##')) || ' ' || ct.yield_unit || '/acre' end as yield_target_text,
  case when ct.duration_min_days is not null or ct.duration_max_days is not null
       then concat_ws('-', ct.duration_min_days, ct.duration_max_days) || ' days' end as duration_text
from public.crop_requirements cr
left join public.soil_parameters sp on sp.code = cr.parameter_code
left join public.crops c on c.code = cr.crop
left join public.crop_targets ct on ct.crop = cr.crop;
revoke all on public.crop_requirements_list from anon;
grant select on public.crop_requirements_list to authenticated;

------------------------------------------------------------------------------
-- Actual against target, per harvest. The area is the plot's when the
-- harvest is for a plot with an area, else the farm's. The planting date is
-- the latest planting activity on that farm (and plot) for the crop, on or
-- before the harvest day.
------------------------------------------------------------------------------
create view public.harvest_vs_target with (security_invoker = true) as
select
  h.id as harvest_id, h.farmer_id, h.farm_id, h.plot_id, h.crop, h.season, h.harvested_on,
  h.quantity, h.unit, h.quantity_kg,
  a.area_acres,
  case when a.area_acres > 0 and h.quantity_kg is not null then round(h.quantity_kg / a.area_acres, 1) end as actual_kg_per_acre,
  case when a.area_acres > 0 and h.unit = 'bags' then round(h.quantity / a.area_acres, 1) end as actual_bags_per_acre,
  ct.yield_target, ct.yield_unit, ct.yield_target_kg_per_acre,
  case
    when a.area_acres is null or a.area_acres <= 0 or ct.yield_target is null then null
    when ct.yield_unit = 'bags' then case when h.unit = 'bags' then round(100 * (h.quantity / a.area_acres) / ct.yield_target, 1) end
    when h.quantity_kg is not null then round(100 * (h.quantity_kg / a.area_acres) / ct.yield_target_kg_per_acre, 1)
  end as yield_pct_of_target,
  pl.planted_on,
  (h.harvested_on - pl.planted_on) as duration_days,
  ct.duration_min_days, ct.duration_max_days,
  case
    when pl.planted_on is null or (ct.duration_min_days is null and ct.duration_max_days is null) then null
    when ct.duration_min_days is not null and h.harvested_on - pl.planted_on < ct.duration_min_days then 'early'
    when ct.duration_max_days is not null and h.harvested_on - pl.planted_on > ct.duration_max_days then 'late'
    else 'within'
  end as duration_status
from public.harvests h
join public.farm_plots fp on fp.id = h.farm_id
left join public.plots p on p.id = h.plot_id
left join public.crop_targets ct on ct.crop = h.crop
left join lateral (
  select round(coalesce(case when p.is_whole_farm then null else p.area_ha end, fp.size_ha) * 2.4710538, 4) as area_acres
) a on true
left join lateral (
  select max(fa.done_on) as planted_on
  from public.farm_activities fa
  where fa.farm_id = h.farm_id and fa.activity_type = 'planting' and fa.deleted_at is null
    and fa.done_on <= h.harvested_on
    and (h.plot_id is null or fa.plot_id is null or fa.plot_id = h.plot_id)
    and (h.crop is null or fa.crop is null or fa.crop = h.crop)
) pl on true
where h.deleted_at is null;
revoke all on public.harvest_vs_target from anon;
grant select on public.harvest_vs_target to authenticated;

------------------------------------------------------------------------------
-- The Harvests list shows each harvest against the crop's targets.
------------------------------------------------------------------------------
drop view public.harvests_list;
create view public.harvests_list with (security_invoker = true) as
select h.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name, p.name as plot_name, p.is_whole_farm as plot_is_whole_farm,
       coalesce((select sum(s.quantity) from public.harvest_sales s
                 where s.harvest_id = h.id and s.deleted_at is null and s.unit = h.unit), 0) as sold_quantity,
       st.sold_kg,
       case when h.quantity_kg is null then null else h.quantity_kg - st.sold_kg end as remaining_kg,
       st.sold_amount_tzs,
       (h.quantity_kg is null) as needs_weight,
       hv.actual_kg_per_acre, hv.actual_bags_per_acre, hv.yield_pct_of_target, hv.yield_target, hv.yield_unit,
       hv.planted_on, hv.duration_days, hv.duration_min_days, hv.duration_max_days, hv.duration_status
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
) st on true
left join public.harvest_vs_target hv on hv.harvest_id = h.id;
revoke all on public.harvests_list from anon;
grant select on public.harvests_list to authenticated;
