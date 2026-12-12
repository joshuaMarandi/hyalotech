-- Irrigation schedules, waterings and the service provider's view.
select tests.set('ifm', tests.create_user('farmer21@hyalo.test', 'farmer')::text);
select tests.set('ifm2', tests.create_user('farmer22@hyalo.test', 'farmer')::text);
select tests.set('isp', tests.create_user('provider21@hyalo.test', 'service_provider')::text);
select tests.set('isp2', tests.create_user('provider22@hyalo.test', 'service_provider')::text);
select tests.set('iag', tests.create_user('agro21@hyalo.test', 'agronomist')::text);
select tests.set('iad', tests.create_user('admin21@hyalo.test', 'admin')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Juma Said', 'male', (select id from public.districts where name = 'Kilosa'), '{tomato}', tests.get('ifm')) returning id)
select tests.set('if1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('if1'), 'tomato', 0.4) returning id)
select tests.set('ip1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Neema Paulo', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('ifm2')) returning id)
select tests.set('if2', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('if2'), 'maize', 1) returning id)
select tests.set('ip2', id::text) from i;

------------------------------------------------------------------------------
select tests.login(tests.get('ifm'));
with i as (insert into public.irrigation_schedules (farm_id, provider_id, method, water_source, starts_on, every_days, volume_litres)
  values (tests.get('ip1'), tests.get('isp'), 'drip', 'borehole', current_date - 10, 3, 2000) returning id)
select tests.set('is1', id::text) from i;
select tests.ok((select farmer_id = tests.get('if1') and next_due_on = current_date - 10 from public.irrigation_schedules where id = tests.get('is1')),
  'the farmer adds a schedule; the farmer comes from the farm and the first watering is the start date');
select tests.throws($$insert into public.irrigation_schedules (farm_id, provider_id, method, starts_on, every_days)
  values (tests.get('ip1'), tests.get('iag'), 'drip', current_date, 2)$$,
  'only a service provider can be given a schedule');
select tests.throws($$insert into public.irrigation_schedules (farm_id, method, starts_on, every_days)
  values (tests.get('ip2'), 'drip', current_date, 2)$$,
  'a farmer cannot add a schedule to another farmer''s farm');
select tests.ok((select due_state = 'overdue' from public.irrigation_schedules_list where id = tests.get('is1')),
  'a schedule past its next watering shows as overdue');

select tests.login(tests.get('isp'));
select tests.ok((select count(*) = 1 from public.irrigation_schedules), 'the provider sees the schedule given to them');
select tests.ok((select farmer_name = 'Juma Said' and farm_code is not null from public.irrigation_schedules_list where id = tests.get('is1')),
  'the provider sees the farm and farmer on the list without reading the farmer table');
select tests.ok((select count(*) = 0 from public.farmers), 'the provider still cannot read farmer records');
insert into public.irrigation_runs (schedule_id, done_on, volume_litres) values (tests.get('is1'), current_date, 1800);
select tests.ok((select last_done_on = current_date and next_due_on = current_date + 3 from public.irrigation_schedules where id = tests.get('is1')),
  'a recorded watering moves the next watering forward');
select tests.throws($$insert into public.irrigation_runs (schedule_id, done_on) values (tests.get('is1'), current_date + 4)$$,
  'a watering cannot be dated in the future');
update public.irrigation_schedules set status = 'paused', notes = 'Pump broken' where id = tests.get('is1');
select tests.ok((select status = 'paused' from public.irrigation_schedules where id = tests.get('is1')), 'the provider can pause the schedule');
select tests.throws($$update public.irrigation_schedules set every_days = 1 where id = tests.get('is1')$$,
  'the provider cannot change the plan itself');
select tests.throws($$insert into public.irrigation_schedules (farm_id, method, starts_on, every_days) values (tests.get('ip1'), 'drip', current_date, 2)$$,
  'the provider cannot add schedules');

select tests.login(tests.get('isp2'));
select tests.ok((select count(*) = 0 from public.irrigation_schedules_list), 'another provider sees nothing');
select tests.throws($$insert into public.irrigation_runs (schedule_id, done_on) values (tests.get('is1'), current_date)$$,
  'another provider cannot record waterings');

select tests.login(tests.get('ifm2'));
select tests.ok((select count(*) = 0 from public.irrigation_schedules_list), 'another farmer does not see the schedule');
select tests.ok((select count(*) >= 2 from public.irrigation_providers()), 'a farmer can pick a service provider for their own schedules');
select tests.login(tests.get('iag'));
select tests.ok((select count(*) = 0 from public.irrigation_providers()), 'a role without irrigation rights gets no provider list');

select tests.login(tests.get('iad'));
select tests.ok((select count(*) >= 2 from public.irrigation_providers()), 'an admin can list the service providers');
select tests.ok((select count(*) = 1 from public.irrigation_runs where schedule_id = tests.get('is1')), 'the admin sees the waterings');
select tests.logout();
