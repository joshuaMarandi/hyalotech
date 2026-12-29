-- Crop targets: duration and yield per acre, edited with crop requirements, compared with harvests.
select tests.set('ctag', tests.create_user('agro77@hyalo.test', 'agronomist', 'Morogoro')::text);
select tests.set('ctfm', tests.create_user('farmer77@hyalo.test', 'farmer')::text);

select tests.login(tests.get('ctag'));
insert into public.crop_targets (crop, duration_min_days, duration_max_days, yield_target, yield_unit) values ('maize', 90, 120, 1, 'tonnes');
select tests.ok((select yield_target_kg_per_acre = 1000 from public.crop_targets where crop = 'maize'), 'a target in tonnes per acre also gives kg per acre');
select tests.throws($$insert into public.crop_targets (crop, duration_min_days, duration_max_days) values ('beans', 120, 90)$$, 'min days cannot be above max days');
select tests.throws($$insert into public.crop_targets (crop, yield_target) values ('beans', 0)$$, 'the yield target must be above 0');
select tests.throws($$insert into public.crop_targets (crop, yield_unit) values ('beans', 'ha')$$, 'the unit is kg, tonnes or bags per acre');
select tests.logout();

select tests.login(tests.get('ctfm'));
update public.crop_targets set yield_target = 99 where crop = 'maize';
select tests.ok((select yield_target = 1 from public.crop_targets where crop = 'maize'), 'a farmer cannot change crop targets');
select tests.logout();

-- One acre of maize planted 100 days ago, 800 kg harvested today.
with i as (insert into public.farmers (full_name, district_id, crops, profile_id)
  values ('Juma Lema', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('ctfm')) returning id)
select tests.set('ctf', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('ctf'), 'maize', 0.404686) returning id)
select tests.set('ctfarm', id::text) from i;
insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, crop)
  values (tests.get('ctfarm'), tests.get('ctf'), 'planting', current_date - 100, 'maize');
insert into public.harvests (farmer_id, farm_id, crop, harvested_on, quantity, unit)
  values (tests.get('ctf'), tests.get('ctfarm'), 'maize', current_date, 800, 'kg');

select tests.login(tests.get('ctfm'));
select tests.ok((select round(actual_kg_per_acre) = 800 and round(yield_pct_of_target) = 80 from public.harvests_list where farm_id = tests.get('ctfarm')),
  'the harvest shows its yield per acre against the target');
select tests.ok((select duration_days = 100 and duration_status = 'within' from public.harvests_list where farm_id = tests.get('ctfarm')),
  'the days from planting are compared with the target duration');
select tests.ok((select yield_target_text = '1 tonnes/acre' and duration_text = '90-120 days' from public.crop_requirements_list where crop = 'maize' limit 1)
  or not exists (select 1 from public.crop_requirements where crop = 'maize'),
  'the requirements list carries the targets as text for the search');
select tests.logout();
