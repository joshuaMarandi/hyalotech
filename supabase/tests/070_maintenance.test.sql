-- Maintenance mode switch.
select tests.set('msa', tests.create_user('owner7@hyalo.test', 'super_admin')::text);
select tests.set('mad', tests.create_user('admin7@hyalo.test', 'admin')::text);
select tests.set('mfo', tests.create_user('officer8@hyalo.test', 'field_officer', 'Morogoro')::text);

select tests.ok((public.maintenance_status() ->> 'enabled')::boolean = false, 'maintenance mode starts off');

select tests.login(tests.get('mad'));
select tests.ok(tests.affected($$update public.app_settings set value = '{"enabled": true, "message": ""}' where key = 'system.maintenance'$$) = 0,
  'an admin cannot switch maintenance mode');
select tests.throws($$insert into public.app_settings (key, value) values ('system.other', '{}')$$,
  'an admin cannot add system settings');
select tests.ok(tests.affected($$update public.app_settings set value = value where key = 'support.contacts'$$) = 1,
  'an admin can still edit other settings');
select tests.ok((public.maintenance_status() ->> 'exempt')::boolean = false, 'an admin is not exempt from maintenance mode');

select tests.login(tests.get('mfo'));
select tests.ok(tests.affected($$update public.app_settings set value = '{"enabled": true}' where key = 'system.maintenance'$$) = 0,
  'a field officer cannot switch maintenance mode');

select tests.login(tests.get('msa'));
select tests.ok(tests.affected($$update public.app_settings set value = '{"enabled": true, "message": "Upgrade until 14:00"}' where key = 'system.maintenance'$$) = 1,
  'a super admin can switch maintenance mode on');
select tests.ok((public.maintenance_status() ->> 'exempt')::boolean, 'a super admin is exempt');

select tests.login(tests.get('mfo'));
select tests.ok((public.maintenance_status() ->> 'enabled')::boolean and public.maintenance_status() ->> 'message' = 'Upgrade until 14:00',
  'everyone sees that maintenance is on, with the message');

select tests.logout();
set local role anon;
select tests.ok((public.maintenance_status() ->> 'enabled')::boolean and (public.maintenance_status() ->> 'exempt')::boolean = false,
  'the status is readable before sign-in');
reset role;

update public.app_settings set value = '{"enabled": false, "message": ""}' where key = 'system.maintenance';
