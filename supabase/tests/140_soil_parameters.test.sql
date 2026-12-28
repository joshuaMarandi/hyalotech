-- Plots, sample points, parameter values, five-level requirements and soil reports.
select tests.set('pad', tests.create_user('admin14@hyalo.test', 'admin')::text);
select tests.set('pfo', tests.create_user('officer14@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('plt', tests.create_user('lab14@hyalo.test', 'lab_technician')::text);
select tests.set('pag', tests.create_user('agro14@hyalo.test', 'agronomist')::text);
select tests.set('pfm', tests.create_user('farmer14@hyalo.test', 'farmer')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Neema Kisanga', 'female', (select id from public.districts where name = 'Kilosa'), '{sunflower}', tests.get('pfm')) returning id)
select tests.set('pf1', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('pf1') from public.field_officers where profile_id = tests.get('pfo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('pf1'), 'sunflower', 4) returning id)
select tests.set('pp1', id::text) from i;
insert into public.labs (name) values ('Plot test lab');
insert into public.lab_members (lab_id, profile_id) values ((select id from public.labs where name = 'Plot test lab'), tests.get('plt'));

------------------------------------------------------------------------------
-- Plots
------------------------------------------------------------------------------
select tests.ok((select count(*) = 1 and bool_and(is_whole_farm) and min(area_ha) = 4 from public.plots where farm_id = tests.get('pp1')),
  'a new farm gets a whole-farm plot with the farm size');

select tests.login(tests.get('pfo'));
with i as (insert into public.plots (farm_id, name, area_ha) values (tests.get('pp1'), 'North block', 1.5) returning id)
select tests.set('pl2', id::text) from i;
select tests.throws($$insert into public.plots (farm_id, name, area_ha) values (tests.get('pp1'), 'north block', 1)$$,
  'two plots on one farm cannot share a name');
select tests.throws($$update public.plots set deleted_at = now() where farm_id = tests.get('pp1') and is_whole_farm$$,
  'the whole-farm plot cannot be removed');

------------------------------------------------------------------------------
-- Samples on plots, with several points
------------------------------------------------------------------------------
with i as (insert into public.soil_samples (farm_id, lat, lng) values (tests.get('pp1'), -6.81, 37.01) returning id)
select tests.set('ps1', id::text) from i;
select tests.ok((select p.is_whole_farm from public.soil_samples s join public.plots p on p.id = s.plot_id where s.id = tests.get('ps1')),
  'a sample without a plot goes on the whole-farm plot');
select tests.ok((select count(*) = 1 from public.soil_sample_points where sample_id = tests.get('ps1') and position = 1),
  'the sample''s own coordinates become point 1');

with i as (insert into public.soil_samples (farm_id, plot_id) values (tests.get('pp1'), tests.get('pl2')) returning id)
select tests.set('ps2', id::text) from i;
insert into public.soil_sample_points (sample_id, position, lat, lng, label)
values (tests.get('ps2'), 1, -6.80, 37.00, 'A'), (tests.get('ps2'), 2, -6.801, 37.002, 'B'), (tests.get('ps2'), 3, -6.802, 37.001, 'C');
select tests.ok((select point_count = 3 and plot_name = 'North block' from public.soil_samples_list where id = tests.get('ps2')),
  'one plot holds several samples and one sample holds several points');

select tests.logout();
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('pf1'), 'maize', 1) returning id)
select tests.set('pp2', id::text) from i;
select tests.login(tests.get('pfo'));
select tests.throws($$insert into public.soil_samples (farm_id, plot_id) values (tests.get('pp2'), tests.get('pl2'))$$,
  'a sample cannot use a plot from another farm');

------------------------------------------------------------------------------
-- Parameter values
------------------------------------------------------------------------------
select tests.ok((select count(*) = 23 from public.soil_parameters where kind = 'numeric')
            and (select count(*) = 4 from public.soil_parameters where kind = 'text'),
  '23 numeric (with available P from 0040) and 4 descriptive parameters are seeded');

select tests.throws($$insert into public.soil_result_values (sample_id, parameter_id, value_num)
  values (tests.get('ps1'), (select id from public.soil_parameters where code = 'ph_h2o'), 5.8)$$,
  'a field officer cannot enter results');

select tests.login(tests.get('pag'));
select public.move_sample(tests.get('ps1'), 'dispatched', null, (select id from public.labs where name = 'Plot test lab'));
select tests.login(tests.get('plt'));
select tests.throws($$insert into public.soil_result_values (sample_id, parameter_id, value_num)
  values (tests.get('ps1'), (select id from public.soil_parameters where code = 'ph_h2o'), 5.8)$$,
  'results wait until the lab has received the sample');
select public.move_sample(tests.get('ps1'), 'received');
insert into public.soil_results (sample_id, analysed_on) values (tests.get('ps1'), current_date);
insert into public.soil_result_values (sample_id, parameter_id, value_num)
select tests.get('ps1'), id, v from (values ('ph_h2o', 5.84), ('total_nitrogen', 39.4), ('total_phosphorus', 6.4), ('total_potassium', 47.9)) x (c, v)
join public.soil_parameters on code = c;
insert into public.soil_result_values (sample_id, parameter_id, value_text)
values (tests.get('ps1'), (select id from public.soil_parameters where code = 'soil_texture'), 'loam');
select tests.throws($$insert into public.soil_result_values (sample_id, parameter_id, value_num, value_text)
  values (tests.get('ps1'), (select id from public.soil_parameters where code = 'zinc'), 1, 'x')$$,
  'a value is either a number or a description');
select tests.ok((select ph = 5.84 and nitrogen_pct = 0.004 and texture = 'loam' from public.soil_results where sample_id = tests.get('ps1')),
  'the old result columns are kept filled');
select tests.login(tests.get('pag'));
select tests.ok((select status = 'results_uploaded' and value_count = 5 and ph_h2o = 5.84 from public.soil_samples_list where id = tests.get('ps1')),
  'values are saved one row per parameter and the list shows pH');
select public.move_sample(tests.get('ps1'), 'verified');
select tests.login(tests.get('plt'));
select tests.throws($$update public.soil_result_values set value_num = 6 where sample_id = tests.get('ps1')$$,
  'verified results cannot be changed by the lab');

------------------------------------------------------------------------------
-- Five-level crop requirements
------------------------------------------------------------------------------
select tests.login(tests.get('pag'));
insert into public.crop_requirements (crop, parameter_code, unit, bound_1, bound_2, bound_3, bound_4, rate_1, rate_2, rate_3, rate_4, rate_5)
values ('sunflower', 'zinc', 'ppm', 0.5, 1, 2, 4, 4, 3, 1, 0, 0);
select tests.throws($$insert into public.crop_requirements (crop, parameter_code, unit, bound_1, bound_2, bound_3, bound_4)
  values ('sunflower', 'zinc', 'ppm', 0.5, 1, 2, 4)$$, 'a crop cannot have the same parameter twice');
select tests.throws($$insert into public.crop_requirements (crop, parameter_code, unit, bound_1, bound_2, bound_3, bound_4)
  values ('sunflower', 'boron', 'ppm', 1, 0.5, 2, 4)$$, 'boundaries must go up');
select tests.throws($$insert into public.crop_requirements (crop, parameter_code, unit, bound_1, bound_2)
  values ('sunflower', 'copper', 'ppm', 1, 2)$$, 'boundaries are all four or none');
insert into public.crop_requirements (crop, parameter_code, unit) values ('sunflower', 'iron', 'ppm');
select tests.ok((select needs_review = false and bound_1 is null from public.crop_requirements where crop = 'sunflower' and parameter_code = 'iron'),
  'a parameter without boundaries is allowed and shows as Not rated');

------------------------------------------------------------------------------
-- Library and programme seeds
------------------------------------------------------------------------------
select tests.ok((select count(*) = 16 from public.fertilizer_products where status_note is not null),
  'the 16 Fertilizer Library products are imported');
select tests.ok((select confirm_status = 'confirm' and pack_size = 25 from public.fertilizer_products where name like 'Hortiplus%'),
  'products still to be confirmed keep their warning');
select tests.ok((select count(*) = 13 from public.programme_steps ps join public.crop_programmes cp on cp.id = ps.programme_id where cp.crop = 'sunflower')
            and (select count(*) = 0 from public.programme_steps where method <> 'none' and product_id is null),
  'the sunflower programme has the 13 workbook steps, each with its product');

------------------------------------------------------------------------------
-- Soil reports
------------------------------------------------------------------------------
with i as (insert into public.soil_reports (sample_id, programme_id, field_name, acres, irrigation)
  values (tests.get('ps1'), (select id from public.crop_programmes where crop = 'sunflower'), 'Kiteto', 500, 'rainfed') returning id)
select tests.set('pr1', id::text) from i;
select tests.ok((select report_code ~ '^HF-R-[0-9]{4}-[0-9]{4}$' and bulk_density = 1.3 from public.soil_reports where id = tests.get('pr1')),
  'a report gets an HF-R code and bulk density 1.3 by default');
select tests.throws($$update public.soil_reports set status = 'final' where id = tests.get('pr1')$$,
  'a report cannot be final before the results are approved');

select tests.login(tests.get('pfm'));
select tests.ok((select count(*) = 0 from public.soil_reports where id = tests.get('pr1')), 'a farmer does not see a draft report');

select tests.login(tests.get('pag'));
select public.move_sample(tests.get('ps1'), 'approved');
update public.soil_reports set status = 'final' where id = tests.get('pr1');

select tests.login(tests.get('pfm'));
select tests.ok((select count(*) = 1 from public.soil_reports_list where id = tests.get('pr1')), 'the farmer sees the final report');
select tests.ok((select count(*) = 5 from public.soil_result_values where sample_id = tests.get('ps1')), 'and the values behind it');
update public.soil_reports set comments = 'x' where id = tests.get('pr1');
select tests.ok((select comments is null from public.soil_reports where id = tests.get('pr1')), 'but cannot change it');

select tests.login(tests.get('pfo'));
select tests.ok((select count(*) = 1 from public.soil_reports where id = tests.get('pr1')), 'the assigned field officer can read the report');
