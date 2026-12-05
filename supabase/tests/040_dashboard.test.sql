-- Dashboard summary: figures follow RLS.
select tests.set('dad', tests.create_user('admin4@hyalo.test', 'admin')::text);
select tests.set('dfo', tests.create_user('officer5@hyalo.test', 'field_officer', 'Mbeya')::text);
select tests.set('dfm', tests.create_user('farmer5@hyalo.test', 'farmer')::text);

select tests.login(tests.get('dad'));
with i as (insert into public.farmers (full_name, gender, district_id, crops)
  values ('Rehema Mwakyusa', 'female', (select id from public.districts where name = 'Mbeya City'), '{rice}') returning id)
select tests.set('df1', id::text) from i;
insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('df1'), 'rice', 1.5);

select tests.ok((public.dashboard_summary() -> 'farmers' ->> 'total')::int = (select count(*) from public.farmers where deleted_at is null),
  'admin dashboard counts every farmer');
select tests.ok((public.dashboard_summary() -> 'farms' ->> 'area_ha')::numeric >= 1.5, 'farm area is summed');
select tests.ok(jsonb_array_length(public.dashboard_summary() -> 'farmers' -> 'by_month') = 12, 'registrations cover the last 12 months');
select tests.ok(jsonb_array_length(public.dashboard_summary() -> 'responses' -> 'by_day') = 14, 'responses cover the last 14 days');
select tests.ok(exists (select 1 from jsonb_array_elements(public.dashboard_summary() -> 'farms' -> 'by_crop') e where e ->> 'code' = 'rice' and e ->> 'name_sw' is not null),
  'crops carry both names');

select tests.set('admin_total', public.dashboard_summary() -> 'farmers' ->> 'total');

select tests.login(tests.get('dfo'));
select tests.ok((public.dashboard_summary() -> 'farmers' ->> 'total')::int = (select count(*) from public.farmers where deleted_at is null),
  'an officer dashboard counts exactly the farmers RLS shows the officer');
select tests.ok((public.dashboard_summary() -> 'farmers' ->> 'total')::int < current_setting('tests.admin_total')::int,
  'an officer sees fewer farmers than an admin');

select tests.logout();
select tests.ok(not has_function_privilege('anon', 'public.dashboard_summary()', 'execute'), 'anonymous users cannot read the dashboard');
