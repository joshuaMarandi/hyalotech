-- Soil: laboratories, parameter categories and the soil test configuration
-- references (client changes, December 2026).
--   * The laboratory list is seeded with the labs the company uses.
--   * Every parameter has a category, so "parameter" (anything measured) and
--     "nutrient" (one category) are not confused.
--   * soil_reference_ranges + soil_reference_bands hold the interpretation
--     ranges used to classify lab results (very low ... very high, or text
--     classes such as pH classes). Rows can depend on the soil texture or on
--     the test method. Seeded with the SUA Master Soil Fertility
--     Interpretation Reference supplied by the client.
--   * Crop requirements keep a simple Min and Max per parameter; the
--     classification no longer uses their four boundaries.

insert into public.labs (name)
select v.name from (values ('Crop Nuts'), ('University of Dar es Salaam'), ('IITA'), ('TVLA'), ('TIRDO'), ('SUA'), ('UYOLE')) v(name)
where not exists (select 1 from public.labs l where lower(l.name) = lower(v.name));

------------------------------------------------------------------------------
-- Parameter categories, and the one parameter the reference needs that the
-- lab sheet did not have.
------------------------------------------------------------------------------
alter table public.soil_parameters
  add column category text not null default 'soil_property' check (category in ('macronutrient', 'micronutrient', 'soil_property'));

update public.soil_parameters set category = 'macronutrient'
 where code in ('total_nitrogen', 'total_phosphorus', 'total_potassium', 'sulphur', 'magnesium', 'calcium');
update public.soil_parameters set category = 'micronutrient'
 where code in ('boron', 'zinc', 'iron', 'manganese', 'copper');

insert into public.soil_parameters (code, name_en, name_sw, unit, kind, report_group, min_value, max_value, per_acre, ratable, display_order, category)
values ('available_phosphorus', 'Available Phosphorus', 'Fosforasi inayopatikana', 'mg/kg', 'numeric', 'nutrient', 0, 100000, true, true, 25, 'macronutrient')
on conflict (code) do nothing;

------------------------------------------------------------------------------
-- References
------------------------------------------------------------------------------
create table public.soil_reference_ranges (
  id              smallint generated always as identity primary key,
  -- The measured parameter this row classifies; null for a value worked out
  -- from others (derive).
  parameter_code  text references public.soil_parameters (code) on update cascade,
  derive          text check (derive in ('c_n_ratio', 'esp')),
  name_en         text not null check (length(trim(name_en)) between 1 and 120),
  name_sw         text not null check (length(trim(name_sw)) between 1 and 120),
  unit            text not null default '' check (length(unit) <= 30),
  test_method     text check (test_method is null or length(test_method) <= 120),
  -- Rows for the same parameter that differ by soil texture or test method.
  variant_kind    text check (variant_kind in ('texture', 'method')),
  texture_class   text check (texture_class in ('clayey', 'loamy', 'sandy')),
  is_default      boolean not null default true,
  -- Lab value x factor = value in this row's unit (for example ppm to %).
  convert_factor  numeric(16, 10) not null default 1 check (convert_factor > 0),
  source          text check (source is null or length(source) <= 120),
  notes           text check (notes is null or length(notes) <= 500),
  display_order   smallint not null default 100,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (parameter_code is not null or derive is not null),
  check (variant_kind = 'texture' or texture_class is null)
);

-- Bands in order. A value falls in the first band whose upper limit it does
-- not pass (below it, or equal when upper_inclusive); the last band has no
-- upper limit. level is set for the five standard levels; text classes
-- (pH, EC, C/N, ESP) carry their own label instead.
create table public.soil_reference_bands (
  id              integer generated always as identity primary key,
  reference_id    smallint not null references public.soil_reference_ranges (id) on delete cascade,
  position        smallint not null check (position between 1 and 20),
  level           text check (level in ('very_low', 'low', 'moderate', 'high', 'very_high')),
  label_en        text check (label_en is null or length(label_en) <= 80),
  label_sw        text check (label_sw is null or length(label_sw) <= 80),
  range_text      text not null check (length(range_text) between 1 and 40),
  upper           numeric(14, 4),
  upper_inclusive boolean not null default true,
  unique (reference_id, position),
  check (level is not null or label_en is not null)
);
create index soil_reference_bands_ref_idx on public.soil_reference_bands (reference_id);

create trigger soil_reference_ranges_set_updated_at before update on public.soil_reference_ranges
  for each row execute function public.set_updated_at();
create trigger soil_reference_ranges_audit after insert or update or delete on public.soil_reference_ranges
  for each row execute function public.audit_row_change();

alter table public.soil_reference_ranges enable row level security;
alter table public.soil_reference_bands enable row level security;
create policy soil_reference_ranges_select on public.soil_reference_ranges for select to authenticated using (true);
create policy soil_reference_ranges_write on public.soil_reference_ranges for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));
create policy soil_reference_bands_select on public.soil_reference_bands for select to authenticated using (true);
create policy soil_reference_bands_write on public.soil_reference_bands for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));

-- Saves a reference row and its bands in one go (the settings dialog).
create or replace function public.save_soil_reference(p_ref jsonb, p_bands jsonb)
returns smallint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id smallint := nullif(p_ref ->> 'id', '')::smallint;
  b jsonb;
  i integer := 0;
begin
  if not public.has_permission('settings', 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_bands, '[]')) < 2 then
    raise exception 'Add at least two bands' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.soil_reference_ranges (parameter_code, derive, name_en, name_sw, unit, test_method, variant_kind, texture_class,
                                              is_default, convert_factor, source, notes, display_order, is_active)
    values (nullif(p_ref ->> 'parameter_code', ''), nullif(p_ref ->> 'derive', ''), p_ref ->> 'name_en', coalesce(nullif(p_ref ->> 'name_sw', ''), p_ref ->> 'name_en'),
            coalesce(p_ref ->> 'unit', ''), nullif(p_ref ->> 'test_method', ''), nullif(p_ref ->> 'variant_kind', ''), nullif(p_ref ->> 'texture_class', ''),
            coalesce((p_ref ->> 'is_default')::boolean, true), coalesce(nullif(p_ref ->> 'convert_factor', '')::numeric, 1),
            nullif(p_ref ->> 'source', ''), nullif(p_ref ->> 'notes', ''), coalesce(nullif(p_ref ->> 'display_order', '')::smallint, 100),
            coalesce((p_ref ->> 'is_active')::boolean, true))
    returning id into v_id;
  else
    update public.soil_reference_ranges set
      parameter_code = nullif(p_ref ->> 'parameter_code', ''), derive = nullif(p_ref ->> 'derive', ''),
      name_en = p_ref ->> 'name_en', name_sw = coalesce(nullif(p_ref ->> 'name_sw', ''), p_ref ->> 'name_en'),
      unit = coalesce(p_ref ->> 'unit', ''), test_method = nullif(p_ref ->> 'test_method', ''),
      variant_kind = nullif(p_ref ->> 'variant_kind', ''), texture_class = nullif(p_ref ->> 'texture_class', ''),
      is_default = coalesce((p_ref ->> 'is_default')::boolean, true), convert_factor = coalesce(nullif(p_ref ->> 'convert_factor', '')::numeric, 1),
      source = nullif(p_ref ->> 'source', ''), notes = nullif(p_ref ->> 'notes', ''),
      display_order = coalesce(nullif(p_ref ->> 'display_order', '')::smallint, 100), is_active = coalesce((p_ref ->> 'is_active')::boolean, true)
    where id = v_id;
    if not found then raise exception 'Reference not found' using errcode = 'P0002'; end if;
    delete from public.soil_reference_bands where reference_id = v_id;
  end if;
  for b in select * from jsonb_array_elements(p_bands) loop
    i := i + 1;
    insert into public.soil_reference_bands (reference_id, position, level, label_en, label_sw, range_text, upper, upper_inclusive)
    values (v_id, i, nullif(b ->> 'level', ''), nullif(b ->> 'label_en', ''), nullif(b ->> 'label_sw', ''), b ->> 'range_text',
            case when i = jsonb_array_length(p_bands) then null else nullif(b ->> 'upper', '')::numeric end,
            coalesce((b ->> 'upper_inclusive')::boolean, true));
  end loop;
  return v_id;
end;
$$;
revoke all on function public.save_soil_reference(jsonb, jsonb) from public, anon;
grant execute on function public.save_soil_reference(jsonb, jsonb) to authenticated;

------------------------------------------------------------------------------
-- Seed: Master Soil Fertility Interpretation Reference (SUA)
-- Band: [level, label_en, label_sw, range_text, upper, upper_inclusive]
------------------------------------------------------------------------------
create function pg_temp.ref(p_code text, p_derive text, p_en text, p_sw text, p_unit text, p_method text,
                            p_kind text, p_texture text, p_default boolean, p_factor numeric, p_order smallint, p_bands jsonb, p_notes text default null)
returns void language plpgsql as $$
declare v_id smallint; b jsonb; i integer := 0;
begin
  insert into public.soil_reference_ranges (parameter_code, derive, name_en, name_sw, unit, test_method, variant_kind, texture_class,
                                            is_default, convert_factor, source, notes, display_order)
  values (p_code, p_derive, p_en, p_sw, p_unit, p_method, p_kind, p_texture, p_default, p_factor, 'SUA', p_notes, p_order)
  returning id into v_id;
  for b in select * from jsonb_array_elements(p_bands) loop
    i := i + 1;
    insert into public.soil_reference_bands (reference_id, position, level, label_en, label_sw, range_text, upper, upper_inclusive)
    values (v_id, i, nullif(b ->> 0, ''), nullif(b ->> 1, ''), nullif(b ->> 2, ''), b ->> 3, (b ->> 4)::numeric, coalesce((b ->> 5)::boolean, true));
  end loop;
end $$;

-- Five standard levels: [upper of very low (exclusive), low, medium, high] inclusive.
create function pg_temp.five(p_code text, p_en text, p_sw text, p_unit text, p_method text, p_kind text, p_texture text, p_default boolean,
                             p_factor numeric, p_order smallint, r text[], u numeric[], p_notes text default null)
returns void language sql as $$
  select pg_temp.ref(p_code, null, p_en, p_sw, p_unit, p_method, p_kind, p_texture, p_default, p_factor, p_order, jsonb_build_array(
    jsonb_build_array('very_low', '', '', r[1], u[1], false),
    jsonb_build_array('low', '', '', r[2], u[2], true),
    jsonb_build_array('moderate', '', '', r[3], u[3], true),
    jsonb_build_array('high', '', '', r[4], u[4], true),
    jsonb_build_array('very_high', '', '', r[5], null, true)), p_notes);
$$;

select pg_temp.five('organic_matter', 'Organic matter (OM)', 'Mabaki ya viumbe hai (OM)', '%', null, null, null, true, 1, 10::smallint,
  array['<1.0', '1.0-2.0', '2.1-4.2', '4.3-6.0', '>6.0'], array[1.0, 2.0, 4.2, 6.0]);
select pg_temp.five('organic_carbon', 'Organic carbon (OC)', 'Kaboni hai (OC)', '%', 'Walkley-Black', null, null, true, 1, 20::smallint,
  array['<0.60', '0.60-1.25', '1.26-2.50', '2.51-3.50', '>3.50'], array[0.60, 1.25, 2.50, 3.50]);
-- Total N: very high is not specified in the reference.
select pg_temp.ref('total_nitrogen', null, 'Total nitrogen (N)', 'Nitrojeni yote (N)', '%', 'Kjeldahl', null, null, true, 0.0001, 30::smallint, jsonb_build_array(
  jsonb_build_array('very_low', '', '', '<0.10', 0.10, false),
  jsonb_build_array('low', '', '', '0.10-0.20', 0.20, true),
  jsonb_build_array('moderate', '', '', '0.21-0.50', 0.50, true),
  jsonb_build_array('high', '', '', '>0.50', null, true)), 'Very high: not specified in the reference. Lab value in ppm is converted to % (x 0.0001).');
select pg_temp.ref('available_phosphorus', null, 'Available phosphorus (P)', 'Fosforasi inayopatikana (P)', 'mg/kg', 'Bray-Kurtz 1', 'method', null, true, 1, 40::smallint, jsonb_build_array(
  jsonb_build_array('low', '', '', '<7', 7, false),
  jsonb_build_array('moderate', '', '', '7-20', 20, true),
  jsonb_build_array('high', '', '', '>20', null, true)));
select pg_temp.ref('available_phosphorus', null, 'Available phosphorus (P)', 'Fosforasi inayopatikana (P)', 'mg/kg', 'Olsen', 'method', null, false, 1, 41::smallint, jsonb_build_array(
  jsonb_build_array('low', '', '', '<5', 5, false),
  jsonb_build_array('moderate', '', '', '5-10', 10, true),
  jsonb_build_array('high', '', '', '>10', null, true)));
select pg_temp.five('cec', 'Cation exchange capacity (CEC)', 'Uwezo wa kubadilishana kationi (CEC)', 'cmol(+)/kg', 'Ammonium acetate / sodium acetate', null, null, true, 1, 50::smallint,
  array['<6.0', '6.0-12.0', '12.1-25.0', '25.0-40.0', '>40.0'], array[6.0, 12.0, 25.0, 40.0]);

-- Exchangeable bases: the lab gives mg/kg (ppm); cmol(+)/kg = mg/kg / (atomic mass / charge x 10).
select pg_temp.five('calcium', 'Exchangeable calcium (Ca)', 'Kalsiamu inayobadilishika (Ca)', 'cmol(+)/kg', null, 'texture', 'clayey', false, 1 / 200.4, 60::smallint,
  array['<2.0', '2.0-5.0', '5.1-10.0', '10.1-20.0', '>20.0'], array[2.0, 5.0, 10.0, 20.0], 'Clayey, rich in 2:1 clays. Lab mg/kg / 200.4.');
select pg_temp.five('calcium', 'Exchangeable calcium (Ca)', 'Kalsiamu inayobadilishika (Ca)', 'cmol(+)/kg', null, 'texture', 'loamy', true, 1 / 200.4, 61::smallint,
  array['<0.5', '0.5-2.0', '2.1-4.0', '4.1-6.0', '>6.0'], array[0.5, 2.0, 4.0, 6.0], 'Loamy. Lab mg/kg / 200.4.');
select pg_temp.five('calcium', 'Exchangeable calcium (Ca)', 'Kalsiamu inayobadilishika (Ca)', 'cmol(+)/kg', null, 'texture', 'sandy', false, 1 / 200.4, 62::smallint,
  array['<0.2', '0.2-0.5', '0.6-2.5', '2.6-5.0', '>5.0'], array[0.2, 0.5, 2.5, 5.0], 'Kaolinitic and sandy. Lab mg/kg / 200.4.');
select pg_temp.five('magnesium', 'Exchangeable magnesium (Mg)', 'Magnesiamu inayobadilishika (Mg)', 'cmol(+)/kg', null, 'texture', 'clayey', false, 1 / 121.5, 70::smallint,
  array['<0.3', '0.3-1.0', '1.1-3.0', '3.1-6.0', '>6.0'], array[0.3, 1.0, 3.0, 6.0], 'Clayey. Lab mg/kg / 121.5.');
select pg_temp.five('magnesium', 'Exchangeable magnesium (Mg)', 'Magnesiamu inayobadilishika (Mg)', 'cmol(+)/kg', null, 'texture', 'loamy', true, 1 / 121.5, 71::smallint,
  array['<0.25', '0.25-0.75', '0.75-2.0', '2.1-4.0', '>4.1'], array[0.25, 0.75, 2.0, 4.0], 'Loamy. Lab mg/kg / 121.5.');
select pg_temp.five('magnesium', 'Exchangeable magnesium (Mg)', 'Magnesiamu inayobadilishika (Mg)', 'cmol(+)/kg', null, 'texture', 'sandy', false, 1 / 121.5, 72::smallint,
  array['<0.2', '0.2-0.5', '0.5-1.0', '1.1-2.0', '>2.0'], array[0.2, 0.5, 1.0, 2.0], 'Sandy. Lab mg/kg / 121.5.');
select pg_temp.five('total_potassium', 'Exchangeable potassium (K)', 'Potasiamu inayobadilishika (K)', 'cmol(+)/kg', null, 'texture', 'clayey', false, 1 / 391.0, 80::smallint,
  array['<0.20', '0.20-0.40', '0.41-1.20', '1.21-2.00', '>2.00'], array[0.20, 0.40, 1.20, 2.00], 'Clayey. Lab mg/kg / 391.0.');
select pg_temp.five('total_potassium', 'Exchangeable potassium (K)', 'Potasiamu inayobadilishika (K)', 'cmol(+)/kg', null, 'texture', 'loamy', true, 1 / 391.0, 81::smallint,
  array['<0.13', '0.13-0.25', '0.26-0.80', '0.81-1.35', '>1.35'], array[0.13, 0.25, 0.80, 1.35], 'Loamy. Lab mg/kg / 391.0.');
select pg_temp.five('total_potassium', 'Exchangeable potassium (K)', 'Potasiamu inayobadilishika (K)', 'cmol(+)/kg', null, 'texture', 'sandy', false, 1 / 391.0, 82::smallint,
  array['<0.05', '0.05-0.10', '0.11-0.40', '0.41-0.70', '>0.70'], array[0.05, 0.10, 0.40, 0.70], 'Sandy. Lab mg/kg / 391.0.');
select pg_temp.five('sodium', 'Exchangeable sodium (Na)', 'Sodiamu inayobadilishika (Na)', 'cmol(+)/kg', null, null, null, true, 1 / 229.9, 90::smallint,
  array['<0.10', '0.10-0.30', '0.31-0.70', '0.71-2.00', '>2.00'], array[0.10, 0.30, 0.70, 2.00], 'Lab mg/kg / 229.9.');

select pg_temp.ref('ph_h2o', null, 'Soil pH (H2O)', 'pH ya udongo (H2O)', 'pH', 'Water 1:2.5', null, null, true, 1, 100::smallint, jsonb_build_array(
  jsonb_build_array('', 'Extremely acidic', 'Asidi kali kupita kiasi', '<4.5', 4.5, false),
  jsonb_build_array('', 'Very strongly acidic', 'Asidi kali sana', '4.5-5.0', 5.0, true),
  jsonb_build_array('', 'Strongly acidic', 'Asidi kali', '5.1-5.5', 5.5, true),
  jsonb_build_array('', 'Medium acidic', 'Asidi ya wastani', '5.6-6.0', 6.0, true),
  jsonb_build_array('', 'Slightly acidic', 'Asidi kidogo', '6.1-6.5', 6.5, true),
  jsonb_build_array('', 'Neutral', 'Wastani (neutral)', '6.6-7.3', 7.3, true),
  jsonb_build_array('', 'Mildly alkaline', 'Alkali kidogo', '7.4-7.8', 7.8, true),
  jsonb_build_array('', 'Moderately alkaline', 'Alkali ya wastani', '7.9-8.4', 8.4, true),
  jsonb_build_array('', 'Strongly alkaline', 'Alkali kali', '8.5-9.0', 9.0, true),
  jsonb_build_array('', 'Very strongly alkaline', 'Alkali kali sana', '>9.0', null, true)));
select pg_temp.ref('ec', null, 'Electrical conductivity (ECe), soil extract', 'Upitishaji umeme (ECe), kimiminika cha udongo', 'dS/m', 'Saturated paste extract', null, null, true, 1, 110::smallint, jsonb_build_array(
  jsonb_build_array('', 'No yield reduction', 'Hakuna upungufu wa mavuno', '<1.7', 1.7, false),
  jsonb_build_array('', 'Up to 10% yield reduction', 'Upungufu wa mavuno hadi 10%', '1.7-2.5', 2.5, false),
  jsonb_build_array('', 'Up to 25% yield reduction', 'Upungufu wa mavuno hadi 25%', '2.5-3.8', 3.8, false),
  jsonb_build_array('', 'Up to 50% yield reduction', 'Upungufu wa mavuno hadi 50%', '3.8-5.9', 5.9, false),
  jsonb_build_array('', 'Up to 100% yield reduction', 'Upungufu wa mavuno hadi 100%', '5.9-10.0', null, true)));
select pg_temp.ref(null, 'c_n_ratio', 'C/N ratio (organic matter quality)', 'Uwiano wa C/N (ubora wa mabaki ya viumbe hai)', 'ratio', null, null, null, true, 1, 120::smallint, jsonb_build_array(
  jsonb_build_array('', 'Below 8: outside the reference', 'Chini ya 8: nje ya kipimo', '<8', 8, false),
  jsonb_build_array('', 'Good', 'Nzuri', '8-13', 13, true),
  jsonb_build_array('', 'Moderate', 'Wastani', '14-20', 20, true),
  jsonb_build_array('', 'Poor', 'Duni', '>20', null, true)), 'Worked out as organic carbon (%) / total nitrogen (%).');
select pg_temp.ref(null, 'esp', 'Soil sodicity (ESP = Na / CEC x 100)', 'Usodiamu wa udongo (ESP = Na / CEC x 100)', '%', null, null, null, true, 1, 130::smallint, jsonb_build_array(
  jsonb_build_array('', 'Non-sodic', 'Si sodiki', '<6', 6, false),
  jsonb_build_array('', 'Slightly sodic', 'Sodiki kidogo', '6-10', 10, true),
  jsonb_build_array('', 'Moderately sodic', 'Sodiki ya wastani', '11-15', 15, true),
  jsonb_build_array('', 'Strongly sodic', 'Sodiki kali', '16-25', 25, true),
  jsonb_build_array('', 'Very strongly sodic', 'Sodiki kali sana', '26-35', 35, true),
  jsonb_build_array('', 'Extremely sodic', 'Sodiki kupita kiasi', '>35', null, true)), 'Worked out as exchangeable Na / CEC x 100.');

------------------------------------------------------------------------------
-- Crop requirements list shows the parameter's category.
------------------------------------------------------------------------------
drop view public.crop_requirements_list;
create view public.crop_requirements_list with (security_invoker = true) as
select
  cr.*, sp.name_en as parameter_name_en, sp.name_sw as parameter_name_sw, sp.unit as parameter_unit,
  sp.display_order as parameter_order, sp.category as parameter_category, c.name_en as crop_name_en, c.name_sw as crop_name_sw
from public.crop_requirements cr
left join public.soil_parameters sp on sp.code = cr.parameter_code
left join public.crops c on c.code = cr.crop;
grant select on public.crop_requirements_list to authenticated;
