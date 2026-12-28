-- Demo plots, client changes (December 2026).
--   * The plot and each block are mapped on the map (GeoJSON polygon), and the
--     area is worked out from the boundary; the old "map reference" text stays
--     for plots registered before.
--   * Altitude is measured: the device GPS, or an elevation model for the
--     point when the device gives none. The source is kept.
--   * Blocks have one of six types. Product/control (used by the checks and
--     results) follows from the type.
--   * The change in yield is measured against the farmer's usual practice
--     block, or the average of the control blocks when there is none.

alter table public.demo_plots
  add column boundary jsonb check (boundary is null or boundary ->> 'type' = 'Polygon'),
  add column gps_accuracy_m numeric(7, 1) check (gps_accuracy_m is null or gps_accuracy_m >= 0),
  add column altitude_source text check (altitude_source in ('gps', 'elevation_model'));

alter table public.demo_plot_blocks
  add column boundary jsonb check (boundary is null or boundary ->> 'type' = 'Polygon'),
  add column block_type text check (block_type in ('negative_control', 'farmer_practice', 'standard_control',
                                                    'competitor_treatment', 'hyalofert_treatment', 'combined_treatment'));

update public.demo_plot_blocks set block_type = case kind when 'product' then 'hyalofert_treatment' else 'farmer_practice' end;

-- Area from the boundary, and product/control from the block type.
create or replace function public.demo_plot_area_from_boundary()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.boundary is not null and (tg_op = 'INSERT' or new.boundary is distinct from old.boundary) then
    new.area_m2 := round(public.geojson_area_ha(new.boundary) * 10000, 2);
  end if;
  if tg_table_name = 'demo_plot_blocks' then
    if new.block_type is not null then
      new.kind := case when new.block_type in ('negative_control', 'farmer_practice', 'standard_control') then 'control' else 'product' end;
    end if;
  end if;
  return new;
end;
$$;
create trigger demo_plots_area before insert or update of boundary on public.demo_plots
  for each row execute function public.demo_plot_area_from_boundary();
create trigger demo_plot_blocks_area before insert or update of boundary, block_type on public.demo_plot_blocks
  for each row execute function public.demo_plot_area_from_boundary();

create or replace function public.demo_plot_registration(p jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', p -> 'name', 'objective', p -> 'objective', 'season', p -> 'season', 'crop', p -> 'crop', 'variety', p -> 'variety',
    'products', p -> 'products', 'products_other', p -> 'products_other', 'site_owner', p -> 'site_owner',
    'host_farmer_id', p -> 'host_farmer_id', 'host_farmer_name', p -> 'host_farmer_name', 'institution_name', p -> 'institution_name',
    'farm_id', p -> 'farm_id', 'farm_name', p -> 'farm_name', 'region_id', p -> 'region_id', 'district_id', p -> 'district_id',
    'ward', p -> 'ward', 'village', p -> 'village', 'lat', p -> 'lat', 'lng', p -> 'lng', 'boundary_ref', p -> 'boundary_ref', 'boundary', p -> 'boundary',
    'altitude_m', p -> 'altitude_m', 'altitude_source', p -> 'altitude_source', 'gps_accuracy_m', p -> 'gps_accuracy_m',
    'area_m2', p -> 'area_m2', 'consent_type', p -> 'consent_type', 'officer_id', p -> 'officer_id',
    'planned_planting_on', p -> 'planned_planting_on', 'planned_harvest_on', p -> 'planned_harvest_on'));
$$;

create or replace function public.submit_demo_registration(p_plot uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.demo_plots;
  v_missing text[] := '{}';
begin
  select * into v from public.demo_plots where id = p_plot and deleted_at is null for update;
  if v.id is null or not public.can_access_demo_plot(p_plot, 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'Only a draft registration can be submitted' using errcode = '22023';
  end if;
  if v.crop is null then v_missing := array_append(v_missing, 'crop'); end if;
  if v.site_owner is null then v_missing := array_append(v_missing, 'site_owner'); end if;
  if v.lat is null or v.lng is null then v_missing := array_append(v_missing, 'gps'); end if;
  if v.area_m2 is null then v_missing := array_append(v_missing, 'area'); end if;
  if v.boundary is null and v.boundary_ref is null then v_missing := array_append(v_missing, 'boundary'); end if;
  if v.consent_type is null then v_missing := array_append(v_missing, 'consent'); end if;
  if public.demo_plot_photo_count(p_plot, 'site', true) < 4 then v_missing := array_append(v_missing, 'site_photos'); end if;
  if not exists (select 1 from public.demo_plot_blocks where plot_id = p_plot and kind = 'product')
     or not exists (select 1 from public.demo_plot_blocks where plot_id = p_plot and kind = 'control') then
    v_missing := array_append(v_missing, 'blocks');
  end if;
  if cardinality(v_missing) > 0 then
    raise exception 'Registration incomplete: %', array_to_string(v_missing, ', ') using errcode = '22023', hint = array_to_string(v_missing, ',');
  end if;
  perform set_config('hyalo.demo_status', 'on', true);
  update public.demo_plots set submitted_at = now(), submitted_by = auth.uid() where id = p_plot;
  perform set_config('hyalo.demo_status', 'off', true);
  insert into public.demo_plot_reviews (plot_id, stage, action, by_role) values (p_plot, 'registration', 'submitted', public.current_role_key());
  perform public.notify_l(p.id, 'demo_plot', 'Demo plot ' || v.plot_code || ' is waiting for your review',
                          'Shamba la maonyesho ' || v.plot_code || ' linasubiri ukaguzi wako', '/demo-plots/' || p_plot)
     from public.profiles p join public.roles r on r.id = p.role_id
    where r.key = 'agronomist' and p.is_active;
end;
$$;

drop view public.demo_plot_block_results;
create view public.demo_plot_block_results with (security_invoker = true) as
with blocks as (
  select b.*, sum(b.area_m2) over (partition by b.plot_id) as plot_block_area
  from public.demo_plot_blocks b
),
cost_shares as (
  select c.plot_id, c.amount_tzs, b.id as block_id,
         case when cardinality(c.block_ids) = 0 then b.area_m2 / nullif(b.plot_block_area, 0)
              else b.area_m2 / nullif((select sum(x.area_m2) from public.demo_plot_blocks x where x.id = any (c.block_ids)), 0)
         end as share
  from public.demo_plot_costs c
  join blocks b on b.plot_id = c.plot_id and (cardinality(c.block_ids) = 0 or b.id = any (c.block_ids))
),
costs as (select block_id, sum(amount_tzs * share) as cost_tzs from cost_shares group by block_id),
harvests as (
  select block_id,
         sum(coalesce(marketable_kg, fresh_kg)) as yield_kg,
         sum(fresh_kg) as fresh_kg,
         sum(coalesce(marketable_kg, fresh_kg) * coalesce(price_tzs_per_kg, 0)) as revenue_tzs,
         max(area_m2) as harvested_area_m2
  from public.demo_plot_harvests group by block_id
),
per_block as (
  select b.plot_id, b.id as block_id, b.code, b.name, b.kind, b.block_type, b.area_m2, b.sort,
         h.fresh_kg, h.yield_kg, coalesce(h.harvested_area_m2, b.area_m2) as yield_area_m2,
         round(h.yield_kg / (coalesce(h.harvested_area_m2, b.area_m2) / 4046.856), 1) as yield_kg_per_acre,
         round(h.yield_kg / (coalesce(h.harvested_area_m2, b.area_m2) / 10000), 1) as yield_kg_per_ha,
         round(coalesce(c.cost_tzs, 0), 0) as cost_tzs,
         round(coalesce(c.cost_tzs, 0) / (b.area_m2 / 4046.856), 0) as cost_per_acre_tzs,
         round(coalesce(h.revenue_tzs, 0), 0) as revenue_tzs,
         round(coalesce(h.revenue_tzs, 0) - coalesce(c.cost_tzs, 0), 0) as gross_margin_tzs
  from blocks b
  left join harvests h on h.block_id = b.id
  left join costs c on c.block_id = b.id
)
select p.*,
       case when not ref.is_reference and ref.yield_ha > 0 and p.yield_kg_per_ha is not null
            then round((p.yield_kg_per_ha - ref.yield_ha) / ref.yield_ha * 100, 1) end as yield_change_pct
from per_block p
left join lateral (
  -- Measured against the farmer's usual practice; without one, against the average of the control blocks.
  select coalesce(
           (select avg(x.yield_kg_per_ha) from per_block x
             where x.plot_id = p.plot_id and x.block_type = 'farmer_practice' and x.yield_kg_per_ha is not null),
           (select avg(x.yield_kg_per_ha) from per_block x
             where x.plot_id = p.plot_id and x.kind = 'control' and x.yield_kg_per_ha is not null)) as yield_ha,
         case when exists (select 1 from per_block x where x.plot_id = p.plot_id and x.block_type = 'farmer_practice')
              then p.block_type = 'farmer_practice' else p.kind = 'control' end as is_reference
) ref on true;
grant select on public.demo_plot_block_results to authenticated;

drop view public.demo_plots_list;
create view public.demo_plots_list with (security_invoker = true) as
select d.*,
       c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       r.name as region_name, di.name as district_name,
       coalesce(nullif(o.full_name, ''), o.email::text) as officer_name,
       ss.sample_code as soil_sample_code,
       round(d.area_m2 / 4046.856, 2) as area_acres,
       round(d.area_m2 / 10000, 4) as area_ha,
       (select count(*)::integer from public.demo_plot_blocks b where b.plot_id = d.id) as block_count,
       (select count(*)::integer from public.demo_plot_visits v where v.plot_id = d.id) as visit_count,
       (select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id) as last_visit_on,
       case when d.planted_on is not null and d.status in ('established', 'in_progress')
            then greatest(coalesce((select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id), d.planted_on),
                          d.planted_on) + d.visit_interval_days end as next_visit_due,
       (select coalesce(sum(x.amount_tzs), 0) from public.demo_plot_costs x where x.plot_id = d.id) as total_cost_tzs,
       (d.status = 'draft' and d.submitted_at is not null) as awaiting_registration_review,
       (d.status = 'harvested' and d.results_submitted_at is not null) as awaiting_results_review
from public.demo_plots d
left join public.crops c on c.code = d.crop
left join public.regions r on r.id = d.region_id
left join public.districts di on di.id = d.district_id
left join public.profiles o on o.id = d.officer_id
left join public.soil_samples ss on ss.id = d.soil_sample_id;
grant select on public.demo_plots_list to authenticated;

create or replace function public.demo_plot_checklist(p_plot uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'registration', d.area_m2 is not null and (d.boundary is not null or d.boundary_ref is not null) and d.lat is not null and d.crop is not null,
    'consent_photos', d.consent_type is not null and public.demo_plot_photo_count(d.id, 'site', true) >= 4,
    'approved_first', d.approved_at is not null,
    'blocks', exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id and b.kind = 'product')
              and exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id and b.kind = 'control'),
    'baseline', d.soil_sample_id is not null and public.demo_plot_photo_count(d.id, 'baseline') >= 1,
    'land_planting', exists (select 1 from public.demo_plot_logs l where l.plot_id = d.id and l.kind = 'land_preparation') and d.planted_on is not null,
    'care_monitoring', exists (select 1 from public.demo_plot_applications a where a.plot_id = d.id)
                       and exists (select 1 from public.demo_plot_visits v where v.plot_id = d.id),
    'expenses', exists (select 1 from public.demo_plot_costs c where c.plot_id = d.id),
    'harvest', not exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id
                            and not exists (select 1 from public.demo_plot_harvests h where h.block_id = b.id))
               and exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id)
               and public.demo_plot_photo_count(d.id, 'harvest') >= 1,
    'field_day', exists (select 1 from public.demo_plot_field_days f where f.plot_id = d.id),
    'final_review', d.status = 'closed',
    'visit_photos_missing', (
      select count(*)::integer from public.demo_plot_visits v cross join public.demo_plot_blocks b
       where v.plot_id = d.id and b.plot_id = d.id
         and not exists (select 1 from public.demo_plot_photos ph where ph.plot_id = d.id and ph.kind = 'visit'
                         and ph.record_id = v.id and ph.block_id = b.id)))
  from public.demo_plots d where d.id = p_plot;
$$;
grant execute on function public.demo_plot_checklist(uuid) to authenticated;
