-- Permission engine and row-level security for farmers and farms, proven with
-- real queries per role.

-- Setup as superuser --------------------------------------------------------
select tests.set('sa',  tests.create_user('owner@hyalo.test', 'super_admin')::text);
select tests.set('ad',  tests.create_user('admin@hyalo.test', 'admin')::text);
select tests.set('fo1', tests.create_user('baraka@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('fo2', tests.create_user('rehema@hyalo.test', 'field_officer', 'Mbeya')::text);
select tests.set('fa',  tests.create_user('neema@hyalo.test', 'farmer')::text);
select tests.set('mv',  tests.create_user('board@hyalo.test', 'management_viewer')::text);

with i as (
  insert into public.farmers (full_name, phone, district_id, crops)
  values ('Juma Mwakalinga', '+255754000111', (select id from public.districts where name = 'Kilolo'), '{maize,beans}')
  returning id)
select tests.set('f1', id::text) from i;

with i as (
  insert into public.farmers (full_name, district_id, crops)
  values ('Asha Mwamba', (select id from public.districts where name = 'Mbarali'), '{rice}')
  returning id)
select tests.set('f2', id::text) from i;

with i as (
  insert into public.farmers (full_name, district_id, crops, profile_id)
  values ('Neema Kisanga', (select id from public.districts where name = 'Hai'), '{tomato}', tests.get('fa'))
  returning id)
select tests.set('f3', id::text) from i;

insert into public.officer_assignments (officer_id, farmer_id)
select fo.id, tests.get('f1') from public.field_officers fo where fo.profile_id = tests.get('fo1');

-- IDs and data rules ---------------------------------------------------------
select tests.ok((select count(*) = 3 from public.farmers where farmer_code ~ '^HF-F-[0-9]{6}$'), 'farmer IDs use HF-F-000000 format');
select tests.ok((select count(distinct farmer_code) = 3 from public.farmers), 'farmer IDs are unique');
select tests.ok((select region_id = (select id from public.regions where name = 'Iringa') from public.farmers where id = tests.get('f1')),
  'region is derived from district');
select tests.throws($$insert into public.farmers (full_name, region_id, district_id)
  values ('Wrong Place', (select id from public.regions where name = 'Mbeya'), (select id from public.districts where name = 'Kilolo'))$$,
  'district outside the region is rejected');
select tests.throws($$insert into public.farmers (full_name, crops) values ('Bad Crop', '{coconut_x}')$$, 'unknown crop is rejected');
select tests.throws($$update public.farmers set farmer_code = 'HF-F-999999' where id = tests.get('f1')$$, 'farmer ID cannot be changed');
select tests.ok((select count(*) = 1 from public.field_officers where profile_id = tests.get('fo1') and is_active), 'field officer row created with the role');
select tests.ok(public.geojson_area_ha('{"type":"Polygon","coordinates":[[[36.0,-7.7],[36.000907,-7.7],[36.000907,-7.700904],[36.0,-7.700904],[36.0,-7.7]]]}'::jsonb) between 0.99 and 1.01,
  'boundary area of a 100 m square is 1 ha');
select tests.ok((select count(*) >= 3 from public.audit_logs where table_name = 'farmers' and action = 'INSERT'), 'farmer inserts are audited');

-- Field officer 1 (Iringa): assigned farmers only -----------------------------
select tests.login(tests.get('fo1'));
select tests.ok(public.has_permission('farmers', 'view'), 'officer has farmers.view');
select tests.ok(public.permission_scope('farmers', 'view') = 'assigned', 'officer scope is assigned');
select tests.ok(not public.has_permission('farmers', 'delete'), 'officer cannot delete farmers');
select tests.ok((select count(*) = 1 from public.farmers), 'officer sees exactly the assigned farmer');
select tests.ok((select count(*) = 1 from public.farmers where id = tests.get('f1')), 'officer sees farmer f1');
select tests.ok(tests.affected($$update public.farmers set phone = '+255700000000' where id = tests.get('f2')$$) = 0,
  'officer cannot edit an unassigned farmer');
select tests.ok(tests.affected($$update public.farmers set phone = '+255754000222' where id = tests.get('f1')$$) = 1,
  'officer can edit the assigned farmer');
select tests.throws($$update public.farmers set deleted_at = now() where id = tests.get('f1')$$, 'officer cannot archive a farmer');
select tests.ok((select count(*) = 0 from public.audit_logs), 'officer cannot read the audit log');
select tests.ok((select count(*) = 0 from public.profiles where id <> auth.uid()), 'officer cannot list other users');
select tests.throws($$update public.profiles set role_id = 1 where id = auth.uid()$$, 'user cannot change own role');

with i as (
  insert into public.farmers (full_name, phone, district_id, crops, client_uuid)
  values ('Mussa Kalinga', '+255713000444', (select id from public.districts where name = 'Kilolo'), '{sunflower}', '7d0f6f1e-3b7a-4a59-9f0f-1c6f2f3e8a11')
  returning id, farmer_code)
select tests.set('f4', id::text) from i;
select tests.ok((select count(*) = 2 from public.farmers), 'officer sees the farmer they registered');
select tests.ok((select count(*) = 1 from public.officer_assignments where farmer_id = tests.get('f4')), 'new farmer is auto-assigned to the officer');
select tests.throws($$insert into public.farmers (full_name, client_uuid) values ('Duplicate Sync', '7d0f6f1e-3b7a-4a59-9f0f-1c6f2f3e8a11')$$,
  'same client_uuid cannot create a second farmer');

with i as (
  insert into public.farm_plots (farmer_id, crop, size_ha, lat, lng)
  values (tests.get('f4'), 'sunflower', 1.5, -7.68, 36.03)
  returning id, farm_code)
select tests.set('p1', id::text) from i;
select tests.ok((select farm_code ~ '^HF-P-[0-9]{6}$' from public.farm_plots where id = tests.get('p1')), 'farm ID uses HF-P-000000 format');
select tests.ok((select region_id = (select id from public.regions where name = 'Iringa') from public.farm_plots where id = tests.get('p1')),
  'farm location defaults to the farmer location');
select tests.throws($$insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('f2'), 'rice', 2)$$,
  'officer cannot add a farm to an unassigned farmer');
select tests.throws($$insert into public.farm_plots (farmer_id, crop, size_ha, lat, lng) values (tests.get('f1'), 'maize', 1, 51.5, -0.1)$$,
  'GPS outside Tanzania is rejected');
select tests.logout();

-- Field officer 2 (Mbeya) ------------------------------------------------------
select tests.login(tests.get('fo2'));
select tests.ok((select count(*) = 0 from public.farmers), 'other officer sees no farmers');
select tests.ok((select count(*) = 0 from public.farm_plots), 'other officer sees no farms');
select tests.logout();

-- Farmer: own record only -------------------------------------------------------
select tests.login(tests.get('fa'));
select tests.ok((select count(*) = 1 from public.farmers), 'farmer sees one farmer record');
select tests.ok((select id = tests.get('f3') from public.farmers), 'farmer sees only their own record');
select tests.ok(tests.affected($$update public.farmers set phone = '+255765000999' where id = tests.get('f3')$$) = 1,
  'farmer can edit own record');
select tests.throws($$insert into public.farmers (full_name) values ('Someone Else')$$, 'farmer cannot register farmers');
select tests.throws($$update public.farmers set profile_id = null where id = tests.get('f3')$$, 'farmer cannot unlink own account');
select tests.logout();

-- Management viewer: read everything, change nothing --------------------------
select tests.login(tests.get('mv'));
select tests.ok((select count(*) = 4 from public.farmers), 'management viewer sees all farmers');
select tests.ok(public.has_permission('farmers', 'export'), 'management viewer can export');
select tests.ok(tests.affected($$update public.farmers set phone = '+255700000001'$$) = 0, 'management viewer cannot edit');
select tests.throws($$insert into public.farmers (full_name) values ('Viewer Insert')$$, 'management viewer cannot insert');
select tests.ok(not public.has_permission('users', 'view'), 'management viewer has no user administration');
select tests.logout();

-- Admin -------------------------------------------------------------------------
select tests.login(tests.get('ad'));
select tests.ok((select count(*) = 4 from public.farmers), 'admin sees all farmers');
select tests.ok(tests.affected($$update public.farmers set deleted_at = now() where id = tests.get('f2')$$) = 1, 'admin can archive a farmer');
select tests.ok((select count(*) = 1 from public.audit_logs where table_name = 'farmers' and record_id = tests.get('f2')::text and action = 'UPDATE'),
  'archive is in the audit log');
select tests.ok((select count(*) >= 6 from public.profiles), 'admin can list users');

-- matrix: Admin edits an admin_editable cell of field_officer
select public.save_role_permissions(
  (select id from public.roles where key = 'field_officer'),
  jsonb_build_array(jsonb_build_object(
    'permission_id', (select id from public.permissions where module = 'farmers' and action = 'export'),
    'scope', 'assigned')));
select tests.ok((select scope = 'assigned' from public.role_permissions rp join public.roles r on r.id = rp.role_id
                 join public.permissions p on p.id = rp.permission_id
                 where r.key = 'field_officer' and p.module = 'farmers' and p.action = 'export'),
  'admin granted farmers.export to field officers');
select tests.throws($$select public.save_role_permissions((select id from public.roles where key = 'admin'), '[]'::jsonb)$$,
  'admin cannot edit the admin role');
select tests.throws($$select public.admin_update_user(tests.get('fo1'), 'super_admin', null, true, 'Baraka', null)$$,
  'admin cannot grant super admin');
select tests.throws($$select public.admin_update_user(tests.get('ad'), 'admin', null, false, 'Admin', null)$$,
  'admin cannot deactivate themselves');
select tests.ok((select (public.admin_update_user(tests.get('fo2'), 'agronomist', null, true, 'Rehema Mollel', '+255 754 123 456')).role_id
                 = (select id from public.roles where key = 'agronomist')), 'admin can change an officer to agronomist');
select tests.logout();
select tests.ok((select not is_active from public.field_officers where profile_id = tests.get('fo2')), 'officer row deactivated when role changes');

-- Super Admin withdraws a cell from Admin --------------------------------------
select tests.login(tests.get('sa'));
select tests.ok(public.permission_scope('settings', 'edit') = 'all', 'super admin has every permission');
select public.save_role_permissions(
  (select id from public.roles where key = 'field_officer'),
  jsonb_build_array(jsonb_build_object(
    'permission_id', (select id from public.permissions where module = 'farmers' and action = 'export'),
    'scope', null, 'admin_editable', false)));
select tests.logout();

select tests.login(tests.get('ad'));
select tests.throws($$select public.save_role_permissions(
  (select id from public.roles where key = 'field_officer'),
  jsonb_build_array(jsonb_build_object(
    'permission_id', (select id from public.permissions where module = 'farmers' and action = 'export'),
    'scope', 'all')))$$, 'admin cannot change a cell the super admin locked');
select tests.logout();

-- Ending an assignment removes access -----------------------------------------
update public.officer_assignments set ends_on = current_date - 1, starts_on = current_date - 10
 where farmer_id = tests.get('f1');
select tests.login(tests.get('fo1'));
select tests.ok((select count(*) = 0 from public.farmers where id = tests.get('f1')), 'officer loses access when the assignment ends');
select tests.logout();

-- Anonymous users see nothing ----------------------------------------------------
set local role anon;
select tests.ok((select count(*) = 0 from public.farmers), 'anonymous sees no farmers');
reset role;
