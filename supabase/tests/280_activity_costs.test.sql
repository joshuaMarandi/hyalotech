-- Section 7: costs and harvests are recorded once, in the farm activity.
select tests.set('acfm', tests.create_user('farmer88@hyalo.test', 'farmer')::text);
select tests.set('acad', tests.create_user('admin88@hyalo.test', 'admin')::text);
select tests.set('acfo', tests.create_user('officer88@hyalo.test', 'field_officer', 'Morogoro')::text);
with i as (insert into public.farmers (full_name, district_id, crops, profile_id)
  values ('Asha Kombo', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('acfm')) returning id)
select tests.set('acf', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('acf') from public.field_officers where profile_id = tests.get('acfo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('acf'), 'maize', 2) returning id)
select tests.set('acfarm', id::text) from i;

select tests.login(tests.get('acfm'));
with i as (insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, crop)
  values (tests.get('acfarm'), tests.get('acf'), 'fertilizer', current_date - 3, 'maize') returning id)
select tests.set('aca', id::text) from i;
select public.save_activity_costs(tests.get('aca'),
  '[{"category_code":"crop_management","description":"DAP 2 bags","amount_tzs":180000},{"category_code":"labour","amount_tzs":40000}]');
select tests.ok((select count(*) = 2 and sum(amount_tzs) = 220000 and bool_and(spent_on = current_date - 3 and farm_id = tests.get('acfarm'))
                   from public.farm_expenses where activity_id = tests.get('aca') and deleted_at is null),
  'cost lines become expenses on the activity''s farm and date');
select tests.ok((select cost_tzs = 220000 from public.farm_activities_list where id = tests.get('aca')), 'the activity shows its cost total');
update public.farm_activities set done_on = current_date - 1 where id = tests.get('aca');
select tests.ok((select bool_and(spent_on = current_date - 1) from public.farm_expenses where activity_id = tests.get('aca')),
  'changing the activity date moves its expenses');
select public.save_activity_costs(tests.get('aca'),
  jsonb_build_array(jsonb_build_object('id', (select id from public.farm_expenses where activity_id = tests.get('aca') and category_code = 'labour'),
                                       'category_code', 'labour', 'amount_tzs', 50000)));
select tests.ok((select count(*) = 1 and sum(amount_tzs) = 50000 from public.farm_expenses where activity_id = tests.get('aca') and deleted_at is null),
  'a removed cost line is archived, an edited one updated');
select tests.throws($$select public.save_activity_costs(tests.get('aca'), '[{"category_code":"labour","amount_tzs":0}]')$$, 'a cost needs an amount');

with i as (insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, crop, harvest_quantity, harvest_unit)
  values (tests.get('acfarm'), tests.get('acf'), 'harvesting', current_date, 'maize', 1000, 'kg') returning id)
select tests.set('ach', id::text) from i;
select tests.ok((select quantity_kg = 1000 and harvested_on = current_date from public.harvests where activity_id = tests.get('ach')),
  'a harvesting activity creates the harvest');
update public.farm_activities set harvest_quantity = 1200 where id = tests.get('ach');
select tests.ok((select quantity_kg = 1200 from public.harvests where activity_id = tests.get('ach')), 'the harvest follows the activity');
update public.harvests set quantity = 1100 where activity_id = tests.get('ach');
select tests.ok((select harvest_quantity = 1100 from public.farm_activities where id = tests.get('ach')), 'a harvest edited on the Harvests page updates its activity');
select tests.throws($$insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, harvest_quantity, harvest_unit)
  values (tests.get('acfarm'), tests.get('acf'), 'weeding', current_date, 5, 'kg')$$, 'only harvesting activities carry a harvest');
with i as (insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on)
  values (tests.get('acfarm'), tests.get('acf'), 'general_expense', current_date) returning id)
select tests.set('acg', id::text) from i;
select tests.ok((select activity_type = 'general_expense' from public.farm_activities where id = tests.get('acg')), 'general expense is an activity type');

select tests.login(tests.get('acad'));
update public.farm_activities set deleted_at = now() where id = tests.get('aca');
select tests.ok((select bool_and(deleted_at is not null) from public.farm_expenses where activity_id = tests.get('aca')),
  'archiving the activity archives its expenses');
select tests.logout();
