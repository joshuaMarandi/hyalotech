-- Part 8: activities name a plot (whole farm by default) and the labour used.
select tests.set('p8fo', tests.create_user('officer81@hyalo.test', 'field_officer', 'Morogoro')::text);
with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Saidi Mrisho', (select id from public.districts where name = 'Kilosa'), '{maize}') returning id)
select tests.set('p8f', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('p8f') from public.field_officers where profile_id = tests.get('p8fo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('p8f'), 'maize', 2) returning id)
select tests.set('p8a', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('p8f'), 'beans', 1) returning id)
select tests.set('p8b', id::text) from i;
with i as (insert into public.plots (farm_id, name, area_ha) values (tests.get('p8a'), 'Lower field', 0.8) returning id)
select tests.set('p8plot', id::text) from i;

select tests.login(tests.get('p8fo'));
with i as (insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, labour_workers, labour_days)
  values (tests.get('p8a'), tests.get('p8f'), 'weeding', current_date, 4, 2) returning id)
select tests.set('act1', id::text) from i;
select tests.ok((select plot_is_whole_farm and plot_size_ha = 2 and labour_workers = 4 from public.farm_activities_list where id = tests.get('act1')),
  'without a plot the activity goes on the whole farm, whose size is the farm size');
with i as (insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, plot_id)
  values (tests.get('p8a'), tests.get('p8f'), 'planting', current_date, tests.get('p8plot')) returning id)
select tests.set('act2', id::text) from i;
select tests.ok((select plot_name = 'Lower field' and plot_size_ha = 0.8 from public.farm_activities_list where id = tests.get('act2')),
  'plot size comes from the chosen plot');
select tests.throws($$insert into public.farm_activities (farm_id, farmer_id, activity_type, done_on, plot_id)
  values (tests.get('p8b'), tests.get('p8f'), 'weeding', current_date, tests.get('p8plot'))$$,
  'a plot of another farm is refused');
select tests.throws($$update public.farm_activities set labour_workers = -1 where id = tests.get('act1')$$, 'workers cannot be negative');
select tests.logout();
