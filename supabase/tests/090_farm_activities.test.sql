-- Farm activity log and applications linked to the approved plan.
select tests.set('afo', tests.create_user('officer11@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('afo2', tests.create_user('officer12@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('afm', tests.create_user('farmer11@hyalo.test', 'farmer')::text);
select tests.set('aag', tests.create_user('agro11@hyalo.test', 'agronomist')::text);
select tests.set('aad', tests.create_user('admin11@hyalo.test', 'admin')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Rehema Ally', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('afm')) returning id)
select tests.set('af1', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('af1') from public.field_officers where profile_id = tests.get('afo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('af1'), 'maize', 1.5) returning id)
select tests.set('ap1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('af1'), 'beans', 0.5) returning id)
select tests.set('ap2', id::text) from i;

-- An approved plan with one calendar task, inserted directly (triggers off).
set local session_replication_role = replica;
with s as (insert into public.soil_samples (sample_code, farm_id, farmer_id, status) values ('HF-S-T09001', tests.get('ap1'), tests.get('af1'), 'approved') returning id),
     r as (insert into public.recommendations (rec_code, farm_id, farmer_id, sample_id, crop, area_ha, planting_date, engine, status)
           select 'HF-R-T09001', tests.get('ap1'), tests.get('af1'), s.id, 'maize', 1.5, current_date, '{}'::jsonb, 'approved' from s returning id)
select tests.set('arec', id::text) from r;
with c as (insert into public.application_calendar (recommendation_id, due_on, activity)
  values (tests.get('arec'), current_date, 'Top dress with urea') returning id)
select tests.set('acal', id::text) from c;
set local session_replication_role = origin;

------------------------------------------------------------------------------
select tests.login(tests.get('afo'));
with i as (insert into public.farm_activities (farm_id, activity_type, done_on, notes)
  values (tests.get('ap1'), 'weeding', current_date - 3, 'First weeding') returning id)
select tests.set('aa1', id::text) from i;
select tests.ok((select farmer_id = tests.get('af1') and created_by = tests.get('afo') from public.farm_activities where id = tests.get('aa1')),
  'an officer logs an activity; the farmer comes from the farm');
select tests.throws($$insert into public.farm_activities (farm_id, activity_type, done_on) values (tests.get('ap1'), 'weeding', current_date + 5)$$,
  'an activity cannot be dated in the future');
select tests.throws($$insert into public.farm_activities (farm_id, activity_type, done_on, quantity) values (tests.get('ap1'), 'fertilizer', current_date, 50)$$,
  'a quantity needs a unit');
select tests.throws($$insert into public.farm_activities (farm_id, activity_type, done_on, recommendation_id) values (tests.get('ap2'), 'fertilizer', current_date, tests.get('arec'))$$,
  'a recommendation of another farm cannot be linked');

insert into public.farm_activities (farm_id, activity_type, done_on, recommendation_id, calendar_entry_id, product, quantity, unit)
values (tests.get('ap1'), 'fertilizer', current_date, tests.get('arec'), tests.get('acal'), 'Urea', 75, 'kg');
select tests.logout();
select tests.ok((select done_at is not null from public.application_calendar where id = tests.get('acal')),
  'logging the application ticks the calendar task done (the officer cannot see the plan itself)');
select tests.login(tests.get('afo'));
select tests.ok((select crop = 'maize' from public.farm_activities where calendar_entry_id = tests.get('acal')),
  'the crop is taken from the recommendation');

select tests.login(tests.get('afo2'));
select tests.ok((select count(*) = 0 from public.farm_activities where farmer_id = tests.get('af1')), 'another officer does not see the activities');
select tests.throws($$insert into public.farm_activities (farm_id, activity_type, done_on) values (tests.get('ap1'), 'planting', current_date)$$,
  'another officer cannot log activities on the farm');

select tests.login(tests.get('afm'));
select tests.ok((select count(*) = 2 from public.farm_activities), 'the farmer sees the activities on their farm');
insert into public.farm_activities (farm_id, activity_type, done_on) values (tests.get('ap2'), 'planting', current_date - 1);
select tests.ok((select count(*) = 1 from public.farm_activities where farm_id = tests.get('ap2')), 'the farmer logs their own activity');

select tests.login(tests.get('aag'));
select tests.ok((select count(*) = 0 from public.farm_activities), 'a role without the module sees no activities');

select tests.login(tests.get('aad'));
select tests.ok((select count(*) = 3 from public.farm_activities_list), 'an admin sees all activities in the list view');
select tests.ok((select rec_code = 'HF-R-T09001' and calendar_activity = 'Top dress with urea' from public.farm_activities_list where calendar_entry_id = tests.get('acal')),
  'the list shows the linked plan and task');
update public.farm_activities set deleted_at = now() where id = tests.get('aa1');
select tests.login(tests.get('afo'));
select tests.ok((select count(*) = 0 from public.farm_activities where id = tests.get('aa1')), 'an archived activity is hidden');
select tests.logout();
