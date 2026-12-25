-- Part 1 of the client change request (docs/client/plan.md):
--   plots inside farms, several GPS points per soil sample, a table of soil
--   parameters with one value row per measured parameter, five-level crop
--   requirements, the Fertilizer Library from the workbook, per-crop
--   fertilizer programmes and soil reports.
-- Nothing is deleted. Old result columns and old requirement thresholds stay
-- where they are; their values are copied into the new structure.

------------------------------------------------------------------------------
-- Plots: parts of a farm. Every farm has a "Whole farm" plot so records that
-- predate plots keep working.
------------------------------------------------------------------------------
create table public.plots (
  id            uuid primary key default gen_random_uuid(),
  farm_id       uuid not null references public.farm_plots (id),
  name          text not null check (length(trim(name)) between 1 and 80),
  area_ha       numeric(10, 4) check (area_ha is null or (area_ha > 0 and area_ha < 100000)),
  is_whole_farm boolean not null default false,
  notes         text check (notes is null or length(notes) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid(),
  deleted_at    timestamptz
);

create unique index plots_farm_name_idx on public.plots (farm_id, lower(name)) where deleted_at is null;
create unique index plots_whole_farm_idx on public.plots (farm_id) where is_whole_farm;
create index plots_farm_idx on public.plots (farm_id);

create trigger plots_set_updated_at before update on public.plots
  for each row execute function public.set_updated_at();

create or replace function public.plots_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.farm_id <> old.farm_id then
      raise exception 'A plot cannot move to another farm' using errcode = '42501';
    end if;
    if old.is_whole_farm and (new.deleted_at is not null or not new.is_whole_farm) then
      raise exception 'The whole-farm plot cannot be removed' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger plots_guard before update on public.plots
  for each row execute function public.plots_guard();

insert into public.plots (farm_id, name, area_ha, is_whole_farm, created_by)
select fp.id, 'Whole farm', fp.size_ha, true, fp.created_by from public.farm_plots fp;

create or replace function public.farm_plots_whole_plot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.plots (farm_id, name, area_ha, is_whole_farm, created_by)
  values (new.id, 'Whole farm', new.size_ha, true, new.created_by)
  on conflict do nothing;
  return new;
end;
$$;

create trigger farm_plots_whole_plot after insert on public.farm_plots
  for each row execute function public.farm_plots_whole_plot();

alter table public.plots enable row level security;
create policy plots_select on public.plots for select to authenticated
  using (public.can_access_farm(farm_id, 'view'));
create policy plots_insert on public.plots for insert to authenticated
  with check (public.can_access_farm(farm_id, 'edit') and not is_whole_farm);
create policy plots_update on public.plots for update to authenticated
  using (public.can_access_farm(farm_id, 'edit')) with check (public.can_access_farm(farm_id, 'edit'));

------------------------------------------------------------------------------
-- Soil samples: a plot, and several GPS points (composite samples)
------------------------------------------------------------------------------
alter table public.soil_samples add column plot_id uuid references public.plots (id);
update public.soil_samples s set plot_id = p.id from public.plots p where p.farm_id = s.farm_id and p.is_whole_farm;
create index soil_samples_plot_idx on public.soil_samples (plot_id);

create or replace function public.soil_samples_plot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.plot_id is null then
    select id into new.plot_id from public.plots where farm_id = new.farm_id and is_whole_farm;
  elsif not exists (select 1 from public.plots where id = new.plot_id and farm_id = new.farm_id and deleted_at is null) then
    raise exception 'The plot does not belong to this farm' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger soil_samples_plot before insert or update of plot_id, farm_id on public.soil_samples
  for each row execute function public.soil_samples_plot();

create table public.soil_sample_points (
  id         bigint generated always as identity primary key,
  sample_id  uuid not null references public.soil_samples (id) on delete cascade,
  position   smallint not null default 1 check (position between 1 and 50),
  lat        numeric(9, 6) not null check (lat between -12.5 and -0.5),
  lng        numeric(9, 6) not null check (lng between 29 and 41),
  accuracy_m numeric(7, 2) check (accuracy_m is null or accuracy_m >= 0),
  label      text check (label is null or length(label) <= 60),
  created_at timestamptz not null default now(),
  unique (sample_id, position)
);

insert into public.soil_sample_points (sample_id, position, lat, lng, accuracy_m)
select id, 1, lat, lng, gps_accuracy_m from public.soil_samples where lat is not null and lng is not null;

-- The Android app still sends one point on the sample itself: keep it as point 1.
create or replace function public.soil_samples_first_point()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lat is not null and new.lng is not null
     and not exists (select 1 from public.soil_sample_points where sample_id = new.id) then
    insert into public.soil_sample_points (sample_id, position, lat, lng, accuracy_m)
    values (new.id, 1, new.lat, new.lng, new.gps_accuracy_m);
  end if;
  return new;
end;
$$;

create trigger soil_samples_first_point after insert on public.soil_samples
  for each row execute function public.soil_samples_first_point();

create or replace function public.can_edit_sample_points(p_sample_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_access_sample(p_sample_id, 'soil_samples', 'edit')
      or exists (select 1 from public.soil_samples s
                 where s.id = p_sample_id and s.deleted_at is null and s.status = 'collected' and s.collected_by = auth.uid());
$$;

alter table public.soil_sample_points enable row level security;
create policy soil_sample_points_select on public.soil_sample_points for select to authenticated
  using (exists (select 1 from public.soil_samples s where s.id = sample_id));
create policy soil_sample_points_write on public.soil_sample_points for all to authenticated
  using (public.can_edit_sample_points(sample_id)) with check (public.can_edit_sample_points(sample_id));

------------------------------------------------------------------------------
-- Soil parameters: what a lab can measure. Admins add more without code.
------------------------------------------------------------------------------
create table public.soil_parameters (
  id            smallint generated always as identity primary key,
  code          text not null unique check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  name_en       text not null check (length(trim(name_en)) between 1 and 80),
  name_sw       text not null check (length(trim(name_sw)) between 1 and 80),
  unit          text not null default '' check (length(unit) <= 20),
  kind          text not null default 'numeric' check (kind in ('numeric', 'text')),
  -- Report section: nutrient rows (ppm and kg/acre), soil properties, or descriptions.
  report_group  text not null default 'nutrient' check (report_group in ('nutrient', 'property', 'description')),
  -- Descriptive parameters: allowed answers (empty means free text).
  options       text[] not null default '{}',
  min_value     numeric(12, 4),
  max_value     numeric(12, 4),
  -- Nutrient rows convert ppm to kg/acre with the report's soil volume and bulk density.
  per_acre      boolean not null default false,
  ratable       boolean not null default true,
  display_order smallint not null default 100,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (kind = 'numeric' or (not per_acre and not ratable)),
  check (min_value is null or max_value is null or min_value < max_value)
);

create trigger soil_parameters_set_updated_at before update on public.soil_parameters
  for each row execute function public.set_updated_at();

alter table public.soil_parameters enable row level security;
create policy soil_parameters_select on public.soil_parameters for select to authenticated using (true);
create policy soil_parameters_write on public.soil_parameters for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));

insert into public.soil_parameters (code, name_en, name_sw, unit, kind, report_group, options, min_value, max_value, per_acre, ratable, display_order) values
  ('total_nitrogen',   'Total Nitrogen',                'Nitrojeni yote',             'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  10),
  ('total_phosphorus', 'Total Phosphorus',              'Fosforasi yote',             'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  20),
  ('total_potassium',  'Total Potassium',               'Potasiamu yote',             'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  30),
  ('sulphur',          'Sulfur',                        'Salfa',                      'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  40),
  ('boron',            'Boron',                         'Boroni',                     'ppm',   'numeric', 'nutrient',    '{}', 0, 10000,  true,  true,  50),
  ('zinc',             'Zinc',                          'Zinki',                      'ppm',   'numeric', 'nutrient',    '{}', 0, 10000,  true,  true,  60),
  ('iron',             'Iron',                          'Chuma',                      'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  70),
  ('manganese',        'Manganese',                     'Manganizi',                  'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  80),
  ('copper',           'Copper',                        'Shaba',                      'ppm',   'numeric', 'nutrient',    '{}', 0, 10000,  true,  true,  90),
  ('magnesium',        'Magnesium',                     'Magnesiamu',                 'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  100),
  ('calcium',          'Calcium',                       'Kalsiamu',                   'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  110),
  ('calcium_oxide',    'Calcium Oxide',                 'Oksidi ya kalsiamu',         'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  115),
  ('sodium',           'Sodium',                        'Sodiamu',                    'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  120),
  ('aluminium',        'Aluminium',                     'Alumini',                    'ppm',   'numeric', 'nutrient',    '{}', 0, 100000, true,  true,  130),
  ('organic_carbon',   'Organic Carbon',                'Kaboni hai',                 '%',     'numeric', 'nutrient',    '{}', 0, 100,    false, true,  140),
  ('organic_matter',   'Organic Matter',                'Mabaki ya viumbe hai',       '%',     'numeric', 'nutrient',    '{}', 0, 100,    false, true,  150),
  ('carbonate_cce',    'Carbonate (CCE)',               'Kabonati (CCE)',             '%',     'numeric', 'nutrient',    '{}', 0, 100,    false, true,  160),
  ('ph_h2o',           'pH (H2O)',                      'pH (H2O)',                   '',      'numeric', 'property',    '{}', 2, 11,     false, true,  200),
  ('cec',              'Cation Exchange Capacity (CEC)','Uwezo wa kubadilishana kationi (CEC)', 'cmol/kg', 'numeric', 'property', '{}', 0, 300, false, true, 210),
  ('ec',               'Electrical Conductivity',       'Upitishaji umeme',           'dS/m',  'numeric', 'property',    '{}', 0, 100,    false, true,  220),
  ('bulk_density',     'Bulk Density',                  'Msongamano wa udongo',       'g/cm3', 'numeric', 'property',    '{}', 0.5, 2.5,  false, true,  230),
  ('moisture',         'Moisture Content',              'Unyevu',                     '%',     'numeric', 'property',    '{}', 0, 100,    false, true,  240),
  ('soil_colour',      'Soil Colour',                   'Rangi ya udongo',            '',      'text',    'description', '{}', null, null, false, false, 300),
  ('soil_texture',     'Soil Texture',                  'Umbile la udongo',           '',      'text',    'description',
     '{sand,loamy_sand,sandy_loam,loam,silt_loam,silt,sandy_clay_loam,clay_loam,silty_clay_loam,sandy_clay,silty_clay,clay}', null, null, false, false, 310),
  ('slope',            'Slope of the Land',             'Mteremko wa ardhi',          '',      'text',    'description', '{}', null, null, false, false, 320),
  ('irrigation',       'Mode of Irrigation',            'Njia ya umwagiliaji',        '',      'text',    'description', '{drip,furrow,manual,rainfed}', null, null, false, false, 330);

------------------------------------------------------------------------------
-- One value per measured parameter. Blank (no row) means "Not measured".
------------------------------------------------------------------------------
create table public.soil_result_values (
  sample_id    uuid not null references public.soil_samples (id) on delete cascade,
  parameter_id smallint not null references public.soil_parameters (id),
  value_num    numeric(14, 4),
  value_text   text check (value_text is null or length(value_text) between 1 and 120),
  updated_at   timestamptz not null default now(),
  entered_by   uuid references auth.users (id) default auth.uid(),
  primary key (sample_id, parameter_id),
  check ((value_num is null) <> (value_text is null))
);

create trigger soil_result_values_set_updated_at before update on public.soil_result_values
  for each row execute function public.set_updated_at();

-- Copy the old fixed columns. Unit changes: N % x 10000 = ppm; cmol(+)/kg to
-- mg/kg: K x 391, Ca x 200.4, Mg x 121.5 (atomic weight / charge x 10).
insert into public.soil_result_values (sample_id, parameter_id, value_num, entered_by)
select r.sample_id, p.id, v.val, r.entered_by
from public.soil_results r
cross join lateral (values
  ('ph_h2o', r.ph),
  ('organic_matter', r.organic_matter_pct),
  ('total_nitrogen', r.nitrogen_pct * 10000),
  ('total_phosphorus', r.phosphorus_mgkg),
  ('total_potassium', r.potassium_cmolkg * 391),
  ('calcium', r.calcium_cmolkg * 200.4),
  ('magnesium', r.magnesium_cmolkg * 121.5),
  ('cec', r.cec_cmolkg),
  ('ec', r.ec_dsm),
  ('sulphur', (r.micronutrients ->> 's')::numeric),
  ('zinc', (r.micronutrients ->> 'zn')::numeric),
  ('boron', (r.micronutrients ->> 'b')::numeric),
  ('copper', (r.micronutrients ->> 'cu')::numeric),
  ('iron', (r.micronutrients ->> 'fe')::numeric),
  ('manganese', (r.micronutrients ->> 'mn')::numeric)
) as v (code, val)
join public.soil_parameters p on p.code = v.code
where v.val is not null;

insert into public.soil_result_values (sample_id, parameter_id, value_text, entered_by)
select r.sample_id, p.id, r.texture, r.entered_by
from public.soil_results r join public.soil_parameters p on p.code = 'soil_texture'
where r.texture is not null;

-- Same rule as the results row: only while the lab is working on the sample.
create or replace function public.soil_result_values_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_sample uuid := coalesce(new.sample_id, old.sample_id);
begin
  select status into v_status from public.soil_samples where id = v_sample and deleted_at is null;
  if v_status is null then
    raise exception 'Sample not found' using errcode = 'P0002';
  end if;
  if tg_op = 'UPDATE' and new.sample_id <> old.sample_id then
    raise exception 'Results cannot move to another sample' using errcode = '42501';
  end if;
  if v_status not in ('received', 'in_analysis', 'results_uploaded') then
    raise exception 'Results can be entered once the lab has received the sample, and not after verification'
      using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  new.entered_by := auth.uid();
  return new;
end;
$$;

create trigger soil_result_values_guard before insert or update or delete on public.soil_result_values
  for each row execute function public.soil_result_values_guard();

-- Keep the old fixed columns filled, for the first calculator, the Android
-- app and older reports. Values outside an old column's range are left empty.
create or replace function public.soil_result_values_mirror()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sample uuid := coalesce(new.sample_id, old.sample_id);
  v jsonb;
  num numeric;
begin
  if not exists (select 1 from public.soil_results where sample_id = v_sample) then
    return null;
  end if;
  select coalesce(jsonb_object_agg(p.code, coalesce(to_jsonb(rv.value_num), to_jsonb(rv.value_text))), '{}'::jsonb) into v
  from public.soil_result_values rv join public.soil_parameters p on p.id = rv.parameter_id
  where rv.sample_id = v_sample;

  update public.soil_results set
    ph                 = case when (v ->> 'ph_h2o')::numeric between 2 and 11 then round((v ->> 'ph_h2o')::numeric, 2) end,
    organic_matter_pct = case when (v ->> 'organic_matter')::numeric between 0 and 100 then round((v ->> 'organic_matter')::numeric, 2) end,
    nitrogen_pct       = case when (v ->> 'total_nitrogen')::numeric / 10000 between 0 and 5 then round((v ->> 'total_nitrogen')::numeric / 10000, 3) end,
    phosphorus_mgkg    = case when (v ->> 'total_phosphorus')::numeric between 0 and 2000 then round((v ->> 'total_phosphorus')::numeric, 2) end,
    potassium_cmolkg   = case when (v ->> 'total_potassium')::numeric / 391 between 0 and 50 then round((v ->> 'total_potassium')::numeric / 391, 3) end,
    calcium_cmolkg     = case when (v ->> 'calcium')::numeric / 200.4 between 0 and 200 then round((v ->> 'calcium')::numeric / 200.4, 2) end,
    magnesium_cmolkg   = case when (v ->> 'magnesium')::numeric / 121.5 between 0 and 100 then round((v ->> 'magnesium')::numeric / 121.5, 2) end,
    cec_cmolkg         = case when (v ->> 'cec')::numeric between 0 and 300 then round((v ->> 'cec')::numeric, 2) end,
    ec_dsm             = case when (v ->> 'ec')::numeric between 0 and 100 then round((v ->> 'ec')::numeric, 3) end,
    micronutrients     = jsonb_strip_nulls(jsonb_build_object(
                           's', v -> 'sulphur', 'zn', v -> 'zinc', 'b', v -> 'boron',
                           'cu', v -> 'copper', 'fe', v -> 'iron', 'mn', v -> 'manganese')),
    texture            = case when v ->> 'soil_texture' in ('sand', 'loamy_sand', 'sandy_loam', 'loam', 'silt_loam', 'silt',
                           'sandy_clay_loam', 'clay_loam', 'silty_clay_loam', 'sandy_clay', 'silty_clay', 'clay') then v ->> 'soil_texture' end
  where sample_id = v_sample;
  return null;
end;
$$;

create trigger soil_result_values_mirror after insert or update or delete on public.soil_result_values
  for each row execute function public.soil_result_values_mirror();

alter table public.soil_result_values enable row level security;
create policy soil_result_values_select on public.soil_result_values for select to authenticated
  using (
    public.can_access_sample(sample_id, 'soil_results', 'view')
    or exists (select 1 from public.soil_samples s where s.id = sample_id and s.status = 'approved'
               and public.can_access_sample(s.id, 'soil_reports', 'view'))
  );
create policy soil_result_values_insert on public.soil_result_values for insert to authenticated
  with check (public.can_access_sample(sample_id, 'soil_results', 'create') or public.can_access_sample(sample_id, 'soil_results', 'edit'));
create policy soil_result_values_update on public.soil_result_values for update to authenticated
  using (public.can_access_sample(sample_id, 'soil_results', 'edit'))
  with check (public.can_access_sample(sample_id, 'soil_results', 'edit'));
create policy soil_result_values_delete on public.soil_result_values for delete to authenticated
  using (public.can_access_sample(sample_id, 'soil_results', 'edit'));

------------------------------------------------------------------------------
-- Crop requirements: four boundaries and five rates per parameter.
--   value < bound_1 -> Very low; < bound_2 -> Low; <= bound_3 -> Moderate;
--   <= bound_4 -> High; above -> Very high. No boundaries -> Not rated.
-- Old rows keep their three-level thresholds and are marked for review; they
-- are not converted.
------------------------------------------------------------------------------
alter table public.crop_requirements drop constraint crop_requirements_parameter_check;
alter table public.crop_requirements alter column parameter drop not null;
alter table public.crop_requirements alter column optimal_min drop not null;
alter table public.crop_requirements alter column optimal_max drop not null;
alter table public.crop_requirements
  add column parameter_code text references public.soil_parameters (code) on update cascade,
  add column bound_1 numeric(12, 4),
  add column bound_2 numeric(12, 4),
  add column bound_3 numeric(12, 4),
  add column bound_4 numeric(12, 4),
  add column rate_1 numeric(10, 2) check (rate_1 is null or rate_1 >= 0),
  add column rate_2 numeric(10, 2) check (rate_2 is null or rate_2 >= 0),
  add column rate_3 numeric(10, 2) check (rate_3 is null or rate_3 >= 0),
  add column rate_4 numeric(10, 2) check (rate_4 is null or rate_4 >= 0),
  add column rate_5 numeric(10, 2) check (rate_5 is null or rate_5 >= 0),
  add column needs_review boolean not null default false,
  add constraint crop_requirements_bounds_all check (
    (bound_1 is null) = (bound_2 is null) and (bound_2 is null) = (bound_3 is null) and (bound_3 is null) = (bound_4 is null)),
  add constraint crop_requirements_bounds_ascending check (
    bound_1 is null or (bound_1 < bound_2 and bound_2 < bound_3 and bound_3 < bound_4)),
  add constraint crop_requirements_has_parameter check (parameter is not null or parameter_code is not null);

update public.crop_requirements set needs_review = true, parameter_code = case parameter
  when 'ph' then 'ph_h2o' when 'nitrogen' then 'total_nitrogen' when 'phosphorus' then 'total_phosphorus'
  when 'potassium' then 'total_potassium' else parameter end;

create unique index crop_requirements_crop_code_idx on public.crop_requirements (crop, parameter_code) where parameter_code is not null;

-- Saving a row with the new boundaries counts as the review.
create or replace function public.crop_requirements_reviewed()
returns trigger
language plpgsql
as $$
begin
  if new.bound_1 is not null and (tg_op = 'INSERT' or old.bound_1 is distinct from new.bound_1
      or old.bound_2 is distinct from new.bound_2 or old.bound_3 is distinct from new.bound_3 or old.bound_4 is distinct from new.bound_4) then
    new.needs_review := false;
  end if;
  return new;
end;
$$;

create trigger crop_requirements_reviewed before insert or update on public.crop_requirements
  for each row execute function public.crop_requirements_reviewed();

------------------------------------------------------------------------------
-- Fertilizer Library (sheet 2 of the workbook): confirmation status, and the
-- 16 products imported. pack_size is the bag size.
------------------------------------------------------------------------------
alter table public.fertilizer_products
  add column confirm_status text not null default 'confirmed' check (confirm_status in ('confirmed', 'confirm', 'assumed')),
  add column status_note text check (status_note is null or length(status_note) <= 200);

insert into public.fertilizer_products (name, kind, stage, composition, unit, pack_size, confirm_status, status_note) values
  ('Agricultural lime', 'lime', 'pre_planting', '{"ca": 21}', 'kg', 50, 'assumed', 'Ca % assumed; use label'),
  ('Organic manure / compost', 'organic', 'planting', '{"n": 1.5, "p2o5": 1, "k2o": 1.5}', 'kg', 50, 'assumed', 'Typical values; replace with analysis'),
  ('DAP (18-46-0)', 'fertilizer', 'planting', '{"n": 18, "p2o5": 46}', 'kg', 50, 'confirmed', 'Standard grade'),
  ('NPS (enter label)', 'fertilizer', 'planting', '{"n": 18, "p2o5": 46, "s": 7, "zn": 0.2}', 'kg', 50, 'confirm', 'CONFIRM from bag label'),
  ('Kynoplus Pandia (enter label)', 'fertilizer', 'planting', '{"n": 12, "p2o5": 46, "s": 5, "zn": 0.5}', 'kg', 50, 'confirm', 'CONFIRM from bag label'),
  ('MOP (0-0-60)', 'fertilizer', 'planting', '{"k2o": 60}', 'kg', 50, 'confirmed', 'Standard grade'),
  ('Ammonium Sulphate (21%N, 24%S)', 'fertilizer', 'top_dressing', '{"n": 21, "s": 24}', 'kg', 50, 'confirmed', 'Standard grade'),
  ('Urea (46-0-0)', 'fertilizer', 'top_dressing', '{"n": 46}', 'kg', 50, 'confirmed', 'Standard grade'),
  ('Kynoplus (enter label)', 'fertilizer', 'top_dressing', '{"n": 40, "s": 6}', 'kg', 50, 'confirm', 'CONFIRM from bag label'),
  ('Amidas (enter label)', 'fertilizer', 'top_dressing', '{"n": 40, "s": 5.5}', 'kg', 50, 'confirm', 'CONFIRM from bag label'),
  ('Hortiplus NPK 12-11-18 +Mg,S,Zn', 'fertilizer', 'top_dressing', '{"n": 12, "p2o5": 11, "k2o": 18, "s": 5, "mg": 4, "zn": 0.02}', 'kg', 25, 'confirm',
     'N-P-K as given; CONFIRM Mg, S, Zn and bag size from label'),
  ('CAN (27% N)', 'fertilizer', 'top_dressing', '{"n": 27, "ca": 21}', 'kg', 50, 'confirmed', 'Standard grade; Ca not counted'),
  ('Borax (11% B)', 'foliar', 'foliar', '{"b": 11}', 'kg', 25, 'confirmed', 'Standard grade'),
  ('Zinc sulphate heptahydrate (21% Zn)', 'foliar', 'foliar', '{"s": 11, "zn": 21}', 'kg', 25, 'confirmed', 'Standard grade'),
  ('Moly Bor (Agroglobe Company Limited-Kisutu)', 'foliar', 'foliar', '{"b": 14}', 'kg', 1, 'confirmed', 'Standard grade'),
  ('Falcon Gold Bor -ETG', 'foliar', 'foliar', '{"n": 5, "b": 15}', 'kg', 1, 'confirmed', 'Standard grade')
on conflict (name) do nothing;

------------------------------------------------------------------------------
-- Crop programmes: the workbook's calculation as configurable rules per crop.
--   Requirement (kg/acre) = per_t_yield x yield goal + constant
--                           - soil_factor x soil kg/acre of soil_parameter
--   Step rate methods: fixed; fill_gap (requirement minus what earlier steps
--   supply, divided by the product's nutrient %); share_of_gap (a share of
--   that gap); share_of_requirement (a share of the requirement). Rounded up
--   to `decimals`. Gap steps run in calc_order after the fixed steps.
------------------------------------------------------------------------------
create table public.crop_programmes (
  id                  uuid primary key default gen_random_uuid(),
  crop                text not null references public.crops (code) on update cascade,
  name                text not null check (length(trim(name)) between 2 and 120),
  yield_goal_t_acre   numeric(8, 3) not null check (yield_goal_t_acre > 0),
  soil_volume_m3_acre numeric(8, 2) not null default 735 check (soil_volume_m3_acre > 0),
  notes               text check (notes is null or length(notes) <= 2000),
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid references auth.users (id) default auth.uid(),
  deleted_at          timestamptz
);

create unique index crop_programmes_name_idx on public.crop_programmes (crop, lower(name)) where deleted_at is null;
create trigger crop_programmes_set_updated_at before update on public.crop_programmes
  for each row execute function public.set_updated_at();

create table public.programme_requirements (
  programme_id   uuid not null references public.crop_programmes (id) on delete cascade,
  nutrient       text not null check (nutrient in ('n', 'p2o5', 'k2o', 's', 'mg', 'ca', 'b', 'zn')),
  per_t_yield    numeric(10, 4) not null default 0,
  constant       numeric(10, 4) not null default 0,
  soil_parameter text references public.soil_parameters (code) on update cascade,
  soil_factor    numeric(6, 3) not null default 1,
  primary key (programme_id, nutrient)
);

create table public.programme_steps (
  id           uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.crop_programmes (id) on delete cascade,
  position     smallint not null check (position between 1 and 100),
  stage        text not null check (stage in ('pre_planting', 'planting', 'top_dressing', 'pre_flowering', 'early_flowering',
                                              'flowering_fruiting', 'scouting', 'harvest')),
  timing       text check (timing is null or length(timing) <= 120),
  dap_from     integer check (dap_from between -180 and 400),
  dap_to       integer check (dap_to between -180 and 400),
  product_id   uuid references public.fertilizer_products (id),
  method       text not null check (method in ('fixed', 'fill_gap', 'share_of_gap', 'share_of_requirement', 'none')),
  nutrient     text check (nutrient in ('n', 'p2o5', 'k2o', 's', 'mg', 'ca', 'b', 'zn')),
  share        numeric(6, 4) check (share is null or (share > 0 and share <= 1)),
  fixed_rate   numeric(10, 2) check (fixed_rate is null or fixed_rate >= 0),
  decimals     smallint not null default 0 check (decimals between 0 and 2),
  calc_order   smallint not null default 0,
  in_balance   boolean not null default true,
  how_to_apply text check (how_to_apply is null or length(how_to_apply) <= 600),
  unique (programme_id, position),
  check (dap_from is null or dap_to is null or dap_from <= dap_to),
  check (method <> 'fixed' or (fixed_rate is not null and product_id is not null)),
  check (method not in ('fill_gap', 'share_of_gap', 'share_of_requirement') or (nutrient is not null and product_id is not null)),
  check (method not in ('share_of_gap', 'share_of_requirement') or share is not null)
);

create index programme_steps_programme_idx on public.programme_steps (programme_id);

alter table public.crop_programmes enable row level security;
alter table public.programme_requirements enable row level security;
alter table public.programme_steps enable row level security;
create policy crop_programmes_select on public.crop_programmes for select to authenticated
  using (deleted_at is null or public.has_permission('crop_requirements', 'edit'));
create policy crop_programmes_insert on public.crop_programmes for insert to authenticated
  with check (public.has_permission('crop_requirements', 'create'));
create policy crop_programmes_update on public.crop_programmes for update to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));
create policy programme_requirements_select on public.programme_requirements for select to authenticated using (true);
create policy programme_requirements_write on public.programme_requirements for all to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));
create policy programme_steps_select on public.programme_steps for select to authenticated using (true);
create policy programme_steps_write on public.programme_steps for all to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));

-- Sunflower, from the workbook sample (1.8 t/acre, rainfed). Other crops start empty.
do $$
declare
  v_id uuid;
  p    record;
begin
  insert into public.crop_programmes (crop, name, yield_goal_t_acre, soil_volume_m3_acre, notes)
  values ('sunflower', 'Sunflower, rainfed (workbook sample)', 1.8, 735,
          'Ported from Soil_Test_Report_Template_1.xlsx. The N, P and K constants come from the workbook and are awaiting agronomist confirmation.')
  returning id into v_id;

  insert into public.programme_requirements (programme_id, nutrient, per_t_yield, constant, soil_parameter, soil_factor) values
    (v_id, 'n', 50, 13.7, 'total_nitrogen', 1),
    (v_id, 'p2o5', 0, 42.2, null, 1),
    (v_id, 'k2o', 0, 81.46, 'total_potassium', 1),
    (v_id, 's', 0, 13, null, 1),
    (v_id, 'b', 0, 0.6, null, 1),
    (v_id, 'zn', 0, 1.1, null, 1),
    (v_id, 'mg', 0, 2.2, null, 1);

  for p in select * from (values
    (1, 'pre_planting', '2-3 weeks before planting (Day -21 to -14)', -21, -14, 'Agricultural lime', 'fixed', null, null, 500, 0, 0, false,
       'Broadcast evenly and mix into the top 10-15 cm of soil. Raises soil pH, stops phosphorus and micronutrient lock-up. Do not mix with urea or manure on the same day.'),
    (2, 'planting', 'At planting (Day 0)', 0, 0, 'Organic manure / compost', 'fixed', null, null, 800, 0, 0, false,
       'Place in the planting line at 3-5 cm depth, then cover with soil. Improves nutrient and moisture holding.'),
    (3, 'planting', 'At planting (Day 0)', 0, 0, 'DAP (18-46-0)', 'fill_gap', 'p2o5', null, null, 0, 20, true,
       'Band 5 cm to the side and below the seed. Keep fertilizer off the seed (seed-placed fertilizer can cause injury). Alternatives: NPS or Kynoplus Pandia.'),
    (4, 'planting', 'At planting (Day 0)', 0, 0, 'Zinc sulphate heptahydrate (21% Zn)', 'share_of_gap', 'zn', 0.85, null, 1, 50, true,
       'Zinc application 1 of 2. Band or mix with the basal fertilizer.'),
    (5, 'top_dressing', '30-35 days after planting', 30, 35, 'Urea (46-0-0)', 'fill_gap', 'n', null, null, 0, 30, true,
       'Side-dress in a ring or band 8-10 cm from the plant when soil is moist, and cover lightly. Alternatives: Kynoplus or Amidas.'),
    (6, 'pre_flowering', 'Day 40-45', 40, 45, 'Hortiplus NPK 12-11-18 +Mg,S,Zn', 'fixed', null, null, 150, 0, 0, true,
       'Application 1 of 3. Apply as per label.'),
    (7, 'pre_flowering', 'Day 40-45', 40, 45, 'Borax (11% B)', 'share_of_requirement', 'b', 0.5, null, 1, 10, true,
       'Boron application 1 of 2. Foliar spray early morning or late afternoon. Boron is toxic to the crop above label rate: confirm the rate and spray in 2 splits.'),
    (8, 'pre_flowering', 'Day 40-45', 40, 45, 'Ammonium Sulphate (21%N, 24%S)', 'fill_gap', 's', null, null, 1, 60, true,
       'Sulphur top-up. Apply as per label.'),
    (9, 'early_flowering', 'Day 55-60', 55, 60, 'Hortiplus NPK 12-11-18 +Mg,S,Zn', 'fixed', null, null, 15, 0, 0, true,
       'Application 2 of 3. Apply as per label.'),
    (10, 'flowering_fruiting', 'Day 60-70', 60, 70, 'Borax (11% B)', 'share_of_requirement', 'b', 0.5, null, 1, 10, true,
       'Boron application 2 of 2 (last application).'),
    (11, 'flowering_fruiting', 'Day 60-70', 60, 70, 'Zinc sulphate heptahydrate (21% Zn)', 'share_of_gap', 'zn', 0.15, null, 1, 40, true,
       'Zinc application 2 of 2 (last application).'),
    (12, 'scouting', 'Day 10-90, only when a pest attack is suspected', 10, 90, null, 'none', null, null, null, 0, 0, false,
       'Do not spray on a calendar. Scout first, then spray only if pests or disease are found.'),
    (13, 'harvest', 'Day 90-130', 90, 130, null, 'none', null, null, null, 0, 0, false,
       'With a well-managed farm and good rainfall, expect 1.8-2 t/acre.')
  ) as s (pos, stage, timing, dfrom, dto, product, method, nutrient, share, fixed_rate, decimals, calc_order, in_balance, how)
  loop
    insert into public.programme_steps (programme_id, position, stage, timing, dap_from, dap_to, product_id, method, nutrient,
                                        share, fixed_rate, decimals, calc_order, in_balance, how_to_apply)
    values (v_id, p.pos, p.stage, p.timing, p.dfrom, p.dto,
            (select id from public.fertilizer_products where name = p.product),
            p.method, p.nutrient, p.share, p.fixed_rate, p.decimals, p.calc_order, p.in_balance, p.how);
  end loop;
end
$$;

------------------------------------------------------------------------------
-- Soil reports: the first sheet of the workbook, one or more per sample.
------------------------------------------------------------------------------
create sequence public.soil_report_seq;

create table public.soil_reports (
  id               uuid primary key default gen_random_uuid(),
  report_code      text not null unique,
  sample_id        uuid not null references public.soil_samples (id),
  programme_id     uuid references public.crop_programmes (id),
  field_id         text check (field_id is null or length(field_id) <= 60),
  field_name       text check (field_name is null or length(field_name) <= 120),
  country          text not null default 'Tanzania' check (length(country) <= 60),
  block            text check (block is null or length(block) <= 60),
  section          text check (section is null or length(section) <= 60),
  acres            numeric(10, 2) check (acres is null or acres > 0),
  previous_crop    text check (previous_crop is null or length(previous_crop) <= 60),
  compass          text check (compass is null or compass in ('N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW')),
  irrigation       text check (irrigation is null or irrigation in ('drip', 'furrow', 'manual', 'rainfed')),
  submitted_by     text check (submitted_by is null or length(submitted_by) <= 120),
  received_on      date,
  reported_on      date,
  bulk_density     numeric(5, 3) not null default 1.3 check (bulk_density > 0 and bulk_density < 3),
  soil_volume      numeric(8, 2) not null default 735 check (soil_volume > 0),
  -- Up to three crop choices: [{crop, yield_goal, method}]
  crop_choices     jsonb not null default '[]'::jsonb check (jsonb_typeof(crop_choices) = 'array' and jsonb_array_length(crop_choices) <= 3),
  -- Second depth (6-24"): {ph, moisture, cec} as entered by the agronomist.
  subsoil          jsonb not null default '{}'::jsonb check (jsonb_typeof(subsoil) = 'object'),
  comments         text check (comments is null or length(comments) <= 6000),
  snapshot_summary text check (snapshot_summary is null or length(snapshot_summary) <= 2000),
  status           text not null default 'draft' check (status in ('draft', 'final')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references auth.users (id) default auth.uid(),
  deleted_at       timestamptz
);

create index soil_reports_sample_idx on public.soil_reports (sample_id);

create or replace function public.soil_reports_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.report_code := 'HF-R-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.soil_report_seq')::text, 4, '0');
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.report_code := old.report_code;
    new.sample_id := old.sample_id;
  end if;
  if new.status = 'final' and not exists (select 1 from public.soil_samples where id = new.sample_id and status = 'approved') then
    raise exception 'A report can be final only after the results are approved' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger soil_reports_before_write before insert or update on public.soil_reports
  for each row execute function public.soil_reports_before_write();
create trigger soil_reports_set_updated_at before update on public.soil_reports
  for each row execute function public.set_updated_at();

alter table public.soil_reports enable row level security;
create policy soil_reports_select on public.soil_reports for select to authenticated
  using (
    (deleted_at is null and public.can_access_sample(sample_id, 'soil_reports', 'view')
      and (status = 'final' or public.has_permission('soil_reports', 'edit')))
    or (deleted_at is not null and public.permission_scope('soil_reports', 'delete') = 'all')
  );
create policy soil_reports_insert on public.soil_reports for insert to authenticated
  with check (public.can_access_sample(sample_id, 'soil_reports', 'create'));
create policy soil_reports_update on public.soil_reports for update to authenticated
  using (public.can_access_sample(sample_id, 'soil_reports', 'edit'))
  with check (public.can_access_sample(sample_id, 'soil_reports', 'edit'));

-- Agronomists write the reports; field officers may read and download them.
insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, g.scope, true
from (values ('agronomist', 'create', 'all'), ('agronomist', 'edit', 'all'), ('agronomist', 'approve', 'all'),
             ('field_officer', 'view', 'assigned'), ('field_officer', 'export', 'assigned')) as g (role_key, action, scope)
join public.roles r on r.key = g.role_key
join public.permissions pm on pm.module = 'soil_reports' and pm.submodule = '' and pm.action = g.action
-- The matrix already has a row per action with no scope (not granted).
on conflict (role_id, permission_id) do update set scope = excluded.scope where public.role_permissions.scope is null;

------------------------------------------------------------------------------
-- Views
------------------------------------------------------------------------------
create or replace view public.soil_samples_list with (security_invoker = true) as
select
  s.id, s.sample_code, s.client_uuid, s.farm_id, s.farmer_id, s.region_id, s.sampled_on, s.depth_cm,
  s.lat, s.lng, s.photo_path, s.notes, s.status, s.lab_id, s.status_changed_at, s.collected_by,
  s.created_at, s.updated_at, s.deleted_at,
  fp.farm_code, fp.name as farm_name, fp.crop,
  f.farmer_code, f.full_name as farmer_name,
  rg.name as region_name,
  l.name as lab_name,
  coalesce(nullif(p.full_name, ''), p.email::text) as collected_by_name,
  r.id as result_id, r.ph, r.organic_matter_pct, r.nitrogen_pct, r.phosphorus_mgkg, r.potassium_cmolkg,
  r.analysed_on,
  s.plot_id, pl.name as plot_name, pl.is_whole_farm as plot_is_whole_farm,
  (select count(*) from public.soil_sample_points sp where sp.sample_id = s.id)::int as point_count,
  (select count(*) from public.soil_result_values v where v.sample_id = s.id)::int as value_count,
  (select v.value_num from public.soil_result_values v join public.soil_parameters sp on sp.id = v.parameter_id
    where v.sample_id = s.id and sp.code = 'ph_h2o') as ph_h2o
from public.soil_samples s
join public.farm_plots fp on fp.id = s.farm_id
join public.farmers f on f.id = s.farmer_id
left join public.regions rg on rg.id = s.region_id
left join public.labs l on l.id = s.lab_id
left join public.profiles p on p.id = s.collected_by
left join public.soil_results r on r.sample_id = s.id
left join public.plots pl on pl.id = s.plot_id;

create view public.soil_reports_list with (security_invoker = true) as
select
  sr.id, sr.report_code, sr.sample_id, sr.programme_id, sr.field_name, sr.acres, sr.status, sr.reported_on,
  sr.created_at, sr.updated_at, sr.deleted_at,
  s.sample_code, s.sampled_on, s.farmer_id, s.farm_id, s.region_id,
  f.full_name as farmer_name, f.farmer_code, fp.farm_code, fp.crop,
  cp.name as programme_name, cp.crop as programme_crop,
  rg.name as region_name
from public.soil_reports sr
join public.soil_samples s on s.id = sr.sample_id
join public.farmers f on f.id = s.farmer_id
join public.farm_plots fp on fp.id = s.farm_id
left join public.crop_programmes cp on cp.id = sr.programme_id
left join public.regions rg on rg.id = s.region_id;

create view public.crop_requirements_list with (security_invoker = true) as
select
  cr.*, sp.name_en as parameter_name_en, sp.name_sw as parameter_name_sw, sp.unit as parameter_unit,
  sp.display_order as parameter_order, c.name_en as crop_name_en, c.name_sw as crop_name_sw
from public.crop_requirements cr
left join public.soil_parameters sp on sp.code = cr.parameter_code
left join public.crops c on c.code = cr.crop;

------------------------------------------------------------------------------
-- Audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['plots', 'soil_sample_points', 'soil_parameters', 'soil_result_values', 'crop_programmes',
                           'programme_requirements', 'programme_steps', 'soil_reports'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;
