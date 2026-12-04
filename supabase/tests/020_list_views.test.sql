-- List views must respect the caller's RLS (security_invoker).
select tests.set('ad',  tests.create_user('admin2@hyalo.test', 'admin')::text);
select tests.set('fo1', tests.create_user('officer2@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('mv',  tests.create_user('viewer2@hyalo.test', 'management_viewer')::text);

with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Zawadi Mtweve', (select id from public.districts where name = 'Kilolo'), '{tomato}') returning id)
select tests.set('f1', id::text) from i;
with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Hamisi Swai', (select id from public.districts where name = 'Hai'), '{coffee}') returning id)
select tests.set('f2', id::text) from i;
insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('f1'), 'tomato', 0.8), (tests.get('f1'), 'onion', 0.5), (tests.get('f2'), 'coffee', 2);
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('f1') from public.field_officers where profile_id = tests.get('fo1');

select tests.login(tests.get('fo1'));
select tests.ok((select count(*) = 1 from public.farmers_list), 'officer sees one row in farmers_list');
select tests.ok((select farm_count = 2 and total_ha = 1.3 and region_name = 'Iringa' from public.farmers_list), 'farmers_list counts farms and hectares');
select tests.ok((select officer_names = 'Officer2' from public.farmers_list), 'farmers_list shows the assigned officer');
select tests.ok((select count(*) = 2 from public.farm_plots_list), 'officer sees only farms of assigned farmers');
select tests.ok((select count(*) = 1 from public.users_list), 'officer sees only themselves in users_list');
select tests.ok((select count(*) = 0 from public.audit_logs_list), 'officer sees no audit entries');
select tests.logout();

select tests.login(tests.get('mv'));
select tests.ok((select count(*) = 2 from public.farmers_list), 'viewer sees all farmers in the list view');
select tests.ok((select count(*) = 3 from public.farm_plots_list), 'viewer sees all farms in the list view');
select tests.logout();

select tests.login(tests.get('ad'));
select tests.ok((select count(*) >= 3 from public.users_list), 'admin sees users');
select tests.ok((select count(*) = 1 from public.field_officers_list where farmer_count = 1), 'field_officers_list counts assigned farmers');
select tests.ok((select count(*) > 0 from public.audit_logs_list where table_name = 'farm_plots'), 'admin sees audit entries');
select tests.logout();

set local role anon;
select tests.throws($$select count(*) from public.farmers_list$$, 'anonymous cannot read list views');
reset role;
